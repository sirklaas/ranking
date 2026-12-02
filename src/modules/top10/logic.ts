import { Top10State, Top10Phase, Top10Vote, Top10Result, Top10QuestionState } from './types';
import { rankingService } from '@/lib/pocketbase';
import { broadcastSessionPatch } from '@/lib/localDisplaySync';
import { nextSessionCueVersion } from '@/lib/cueSync.mjs';

const createEmptyQuestion = (questionIndex: number): Top10QuestionState => ({
    questionIndex,
    phase: 'intro',
    votes: [],
    results: [],
});

export const getInitialState = (allPlayerNames: string[] = []): Top10State => ({
    currentFase: '',
    currentQuestion: createEmptyQuestion(0),
    allPlayerNames,
});

// Persist state via server session-state route with monotonic cueVersion + 0ms local Display broadcast
export const persistState = async (sessionId: string, state: Top10State): Promise<void> => {
    const cueVersion = nextSessionCueVersion(sessionId);
    const serialized = JSON.stringify(state);
    broadcastSessionPatch(sessionId, { top10_state: serialized }, cueVersion);
    const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id: sessionId,
            cueVersion,
            data: { top10_state: serialized },
        }),
    });
    if (!res.ok) {
        await rankingService.updateSession(sessionId, { top10_state: serialized });
    }
};

/**
 * Core update function for Top10State using Optimistic Concurrency Control (OCC) / Jitter Retry.
 */
export const updateState = async (sessionId: string, updater: (current: Top10State) => Top10State): Promise<Top10State> => {
    const maxRetries = 10;
    let lastError: Error | null = null;

    for (let i = 0; i < maxRetries; i++) {
        try {
            // 1. Fetch latest session
            const session = await rankingService.getSessionById(sessionId) as unknown as { top10_state?: string | Top10State };
            if (!session) throw new Error('Session not found');

            // 2. Extract current state
            let top10State: Top10State | null = null;
            if (session.top10_state) {
                top10State = typeof session.top10_state === 'string'
                    ? JSON.parse(session.top10_state) as Top10State
                    : session.top10_state;
            }

            const current = top10State || getInitialState();

            // 3. Apply changes via updater function
            const newState = updater(current);

            // 4. Save to top-level state field
            await rankingService.updateSession(sessionId, {
                top10_state: JSON.stringify(newState),
            });

            return newState;
        } catch (err: unknown) {
            if (err instanceof Error) {
                console.warn(`[Top10] Update attempt ${i + 1} failed, retrying...`, err.message);
                lastError = err;
            }
            // Jittered backoff to prevent thundering herd
            await new Promise(r => setTimeout(r, 100 + Math.random() * 200));
        }
    }

    throw lastError || new Error('Failed to update Top10 state after max retries');
};

// Start voting phase
export const startVoting = async (
    sessionId: string,
    currentState: Top10State
): Promise<Top10State> => {
    const newState: Top10State = {
        ...currentState,
        currentQuestion: {
            ...currentState.currentQuestion,
            phase: 'voting',
            votes: [],
            results: [],
        },
        allPlayerNames: currentState.allPlayerNames?.length > 0 ? currentState.allPlayerNames : [],
    };
    await persistState(sessionId, newState);
    return newState;
};

export interface VoteAckResult<TState> {
    ok: boolean;
    state: TState;
    closed?: boolean;
    error?: string;
}

// Player submits a vote with explicit server acknowledgement
export const submitVoteAck = async (
    sessionId: string,
    currentState: Top10State,
    voterId: string,
    voterName: string,
    teamNumber: number,
    chosenPlayerId: string,
    chosenPlayerName: string,
    faseKey?: string
): Promise<VoteAckResult<Top10State>> => {
    const roundScope = faseKey || currentState?.currentFase || `q${currentState?.currentQuestion?.questionIndex ?? 0}`;
    const idempotencyKey = `${sessionId}::top10:${roundScope}::${voterId}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
        const res = await fetch('/api/top10-vote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
                sessionId,
                fase: faseKey || currentState?.currentFase || undefined,
                questionIndex: currentState?.currentQuestion?.questionIndex,
                voterId,
                voterName,
                teamNumber,
                chosenPlayerId,
                chosenPlayerName,
                idempotencyKey,
            }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.success !== true || !data?.state) {
            return {
                ok: false,
                state: (data?.state as Top10State) || currentState,
                closed: Boolean(data?.closed),
                error:
                    data?.error ||
                    (data?.closed
                        ? 'De stemronde is inmiddels gesloten.'
                        : 'Stem kon niet worden opgeslagen. Tik op Opnieuw versturen.'),
            };
        }

        return { ok: true, state: data.state as Top10State };
    } catch (err) {
        console.error('[top10] Error submitting vote:', err);
        return {
            ok: false,
            state: currentState,
            error: 'Geen verbinding met de server. Tik op Opnieuw versturen.',
        };
    } finally {
        clearTimeout(timer);
    }
};

// Player submits a vote (backwards-compatible wrapper)
export const submitVote = async (
    sessionId: string,
    currentState: Top10State,
    voterId: string,
    voterName: string,
    teamNumber: number,
    chosenPlayerId: string,
    chosenPlayerName: string
): Promise<Top10State> => {
    const ack = await submitVoteAck(
        sessionId,
        currentState,
        voterId,
        voterName,
        teamNumber,
        chosenPlayerId,
        chosenPlayerName
    );
    return ack.state;
};

// Compute top 10 results from votes
export const computeResults = (votes: Top10Vote[]): Top10Result[] => {
    const tally: Record<string, number> = {};
    votes.forEach((v) => {
        tally[v.chosenPlayerName] = (tally[v.chosenPlayerName] || 0) + 1;
    });

    const totalVotes = votes.length;
    const sorted = Object.entries(tally)
        .map(([playerName, voteCount]) => ({
            playerName,
            votes: voteCount,
            percentage: totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0,
        }))
        .sort((a, b) => b.votes - a.votes);

    const results = sorted.slice(0, 10);

    // Winner Tie-Breaker (v9.4.1): If Rank 1 and 2 are tied in votes, add +1% to Rank 1
    if (results.length > 1 && results[0].votes === results[1].votes && results[0].votes > 0) {
        results[0].percentage += 1;
    }

    return results;
};

// Show results
export const showResults = async (
    sessionId: string,
    currentState: Top10State
): Promise<Top10State> => {
    let freshState = currentState;
    try {
        const session = await rankingService.getSessionById(sessionId) as Record<string, unknown>;
        if (session?.top10_state) {
            const parsed = typeof session.top10_state === 'string' ? JSON.parse(session.top10_state as string) : session.top10_state as Top10State;
            if (parsed) freshState = parsed;
        }
    } catch (e) {
        console.warn('[Top10] Could not fetch fresh state before showResults, using local:', e);
    }

    const results = computeResults(freshState?.currentQuestion?.votes || []);

    const newState: Top10State = {
        ...freshState,
        currentQuestion: {
            ...freshState.currentQuestion,
            phase: 'results',
            results,
        },
    };

    await persistState(sessionId, newState);
    return newState;
};

// Move to next question
export const nextQuestion = async (
    sessionId: string,
    currentState: Top10State
): Promise<Top10State> => {
    const nextIndex = currentState.currentQuestion.questionIndex + 1;

    const newState: Top10State = {
        ...currentState,
        currentQuestion: createEmptyQuestion(nextIndex),
    };

    await persistState(sessionId, newState);
    return newState;
};

// Set phase explicitly
export const setPhase = async (
    sessionId: string,
    currentState: Top10State,
    phase: Top10Phase
): Promise<Top10State> => {
    const newState: Top10State = {
        ...currentState,
        currentQuestion: {
            ...currentState.currentQuestion,
            phase,
        },
    };

    await persistState(sessionId, newState);
    return newState;
};

// Update all player names
export const setPlayerNames = async (
    sessionId: string,
    currentState: Top10State,
    allPlayerNames: string[]
): Promise<Top10State> => {
    const newState: Top10State = {
        ...currentState,
        allPlayerNames,
    };

    await persistState(sessionId, newState);
    return newState;
};

// Get voters who have already voted
export const getVoterNames = (state: Top10State): string[] => {
    const votes = state?.currentQuestion?.votes;
    return Array.isArray(votes) ? votes.map((v) => v.voterName) : [];
};

// Check if a specific player has voted
export const hasPlayerVoted = (state: Top10State, playerId: string): boolean => {
    const votes = state?.currentQuestion?.votes;
    return Array.isArray(votes) ? votes.some((v) => v.voterId === playerId) : false;
};

// Get live tally (for real-time word cloud during voting)
export const getLiveTally = (state: Top10State): Top10Result[] => {
    const votes = state?.currentQuestion?.votes;
    if (!votes || votes.length === 0) return [];
    return computeResults(votes);
};
