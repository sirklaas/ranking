import { Top3State, Top3Phase, Top3Vote, Top3Result, Top3QuestionState } from './types';
import { rankingService } from '@/lib/pocketbase';
import { broadcastSessionPatch } from '@/lib/localDisplaySync';
import { nextSessionCueVersion } from '@/lib/cueSync.mjs';

const createEmptyQuestion = (questionIndex: number, phase: Top3Phase = 'voting'): Top3QuestionState => ({
  questionIndex,
  phase,
  votes: [],
  results: [],
});

export const getInitialState = (allPlayerNames: string[] = []): Top3State => ({
  currentFase: '',
  currentQuestion: createEmptyQuestion(0, 'voting'),
  allPlayerNames,
});

// Persist state via server session-state route with monotonic cueVersion + 0ms local Display broadcast
export const persistState = async (sessionId: string, state: Top3State): Promise<void> => {
  const cueVersion = nextSessionCueVersion(sessionId);
  const serialized = JSON.stringify(state);
  broadcastSessionPatch(sessionId, { top3_state: serialized }, cueVersion);
  const res = await fetch('/api/session-state', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: sessionId,
      cueVersion,
      data: { top3_state: serialized },
    }),
  });
  if (!res.ok) {
    // Fallback to direct PB if needed
    await rankingService.updateSession(sessionId, { top3_state: serialized });
  }
};

/**
 * Core update function for Top3State using Optimistic Concurrency Control (OCC) / Jitter Retry.
 */
export const updateState = async (sessionId: string, updater: (current: Top3State) => Top3State): Promise<Top3State> => {
  const maxRetries = 10;
  let lastError: Error | null = null;

  for (let i = 0; i < maxRetries; i++) {
    try {
      // 1. Fetch latest session
      const session = await rankingService.getSessionById(sessionId) as unknown as { top3_state?: string | Top3State };
      if (!session) throw new Error('Session not found');

      // 2. Extract current state
      let top3State: Top3State | null = null;
      if (session.top3_state) {
        top3State = typeof session.top3_state === 'string'
          ? JSON.parse(session.top3_state) as Top3State
          : session.top3_state;
      }

      const current = top3State || getInitialState();

      // 3. Apply changes via updater function
      const newState = updater(current);

      // 4. Save to top-level state field
      await rankingService.updateSession(sessionId, {
        top3_state: JSON.stringify(newState),
      });

      return newState;
    } catch (err: unknown) {
      if (err instanceof Error) {
        console.warn(`[Top3] Update attempt ${i + 1} failed, retrying...`, err.message);
        lastError = err;
      }
      // Jittered backoff to prevent thundering herd
      await new Promise(r => setTimeout(r, 100 + Math.random() * 200));
    }
  }

  throw lastError || new Error('Failed to update Top3 state after max retries');
};

export const startVoting = async (
  sessionId: string,
  currentState: Top3State
): Promise<Top3State> => {
  // Always fetch fresh state to prevent race conditions
  let freshState = currentState;
  try {
    const session = await rankingService.getSessionById(sessionId) as Record<string, unknown>;
    if (session?.top3_state) {
      const parsed = typeof session.top3_state === 'string' ? JSON.parse(session.top3_state as string) : session.top3_state as Top3State;
      if (parsed) freshState = parsed;
    }
  } catch (e) { console.warn('[top3] startVoting fresh fetch error:', e); }

  const newState: Top3State = {
    ...freshState,
    currentQuestion: {
      ...(freshState?.currentQuestion || { questionIndex: 0, phase: 'intro', votes: [], results: [] }),
      phase: 'voting',
      votes: [],
      results: [],
    },
    allPlayerNames: freshState?.allPlayerNames?.length > 0 ? freshState.allPlayerNames : (currentState.allPlayerNames || []),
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
  currentState: Top3State,
  voterId: string,
  voterName: string,
  teamNumber: number,
  chosenPlayerId: string,
  chosenPlayerName: string,
  faseKey?: string
): Promise<VoteAckResult<Top3State>> => {
  const roundScope = faseKey || currentState?.currentFase || `q${currentState?.currentQuestion?.questionIndex ?? 0}`;
  const idempotencyKey = `${sessionId}::top3:${roundScope}::${voterId}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch('/api/top3-vote', {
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
        state: (data?.state as Top3State) || currentState,
        closed: Boolean(data?.closed),
        error:
          data?.error ||
          (data?.closed
            ? 'De stemronde is inmiddels gesloten.'
            : 'Stem kon niet worden opgeslagen. Tik op Opnieuw versturen.'),
      };
    }

    return { ok: true, state: data.state as Top3State };
  } catch (err) {
    console.error('[top3] Error submitting vote:', err);
    return {
      ok: false,
      state: currentState,
      error: 'Geen verbinding met de server. Tik op Opnieuw versturen.',
    };
  } finally {
    clearTimeout(timer);
  }
};

// Backwards-compatible wrapper
export const submitVote = async (
  sessionId: string,
  currentState: Top3State,
  voterId: string,
  voterName: string,
  teamNumber: number,
  chosenPlayerId: string,
  chosenPlayerName: string
): Promise<Top3State> => {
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

// Compute top 3 results from votes
export const computeResults = (votes: Top3Vote[]): Top3Result[] => {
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

  const top3 = sorted.slice(0, 3);
  const otherVotes = sorted.slice(3).reduce((sum, item) => sum + item.votes, 0);

  // Winner Tie-Breaker (v9.4.1): If Rank 1 and 2 are tied in votes, add +1% to Rank 1
  if (top3.length > 1 && top3[0].votes === top3[1].votes && top3[0].votes > 0) {
    top3[0].percentage += 1;
  }

  if (otherVotes > 0) {
    top3.push({
      playerName: 'Overige spelers',
      votes: otherVotes,
      percentage: totalVotes > 0 ? Math.round((otherVotes / totalVotes) * 100) : 0,
    });
  }

  return top3;
};

// Show results (presenter triggers after all votes are in)
export const showResults = async (
  sessionId: string,
  currentState: Top3State
): Promise<Top3State> => {
  let freshState = currentState;
  try {
    const session = await rankingService.getSessionById(sessionId) as Record<string, unknown>;
    if (session?.top3_state) {
      const parsed = typeof session.top3_state === 'string' ? JSON.parse(session.top3_state as string) : session.top3_state as Top3State;
      if (parsed) freshState = parsed;
    }
  } catch (e) { console.warn('[top3] showResults fresh fetch error:', e); }

  const results = computeResults(freshState?.currentQuestion?.votes || []);

  const newState: Top3State = {
    ...freshState,
    currentQuestion: {
      ...(freshState?.currentQuestion || { questionIndex: 0, phase: 'intro', votes: [], results: [] }),
      phase: 'results',
      results,
    },
  };

  await persistState(sessionId, newState);
  return newState;
};

// Move to next question (presenter presses arrow right)
export const nextQuestion = async (
  sessionId: string,
  currentState: Top3State
): Promise<Top3State> => {
  let freshState = currentState;
  try {
    const session = await rankingService.getSessionById(sessionId) as Record<string, unknown>;
    if (session?.top3_state) {
      freshState = typeof session.top3_state === 'string' ? JSON.parse(session.top3_state as string) : session.top3_state as Top3State;
    }
  } catch (e) { console.warn('[top3] nextQuestion fresh fetch error:', e); }

  const nextIndex = freshState.currentQuestion.questionIndex + 1;

  const newState: Top3State = {
    ...freshState,
    currentQuestion: createEmptyQuestion(nextIndex),
  };

  await persistState(sessionId, newState);
  return newState;
};

// Set phase explicitly
export const setPhase = async (
  sessionId: string,
  currentState: Top3State,
  phase: Top3Phase
): Promise<Top3State> => {
  const newState: Top3State = {
    ...currentState,
    currentQuestion: {
      ...currentState.currentQuestion,
      phase,
    },
  };

  await persistState(sessionId, newState);
  return newState;
};

// Update all player names (called when session loads)
export const setPlayerNames = async (
  sessionId: string,
  currentState: Top3State,
  allPlayerNames: string[]
): Promise<Top3State> => {
  const newState: Top3State = {
    ...currentState,
    allPlayerNames,
  };

  await persistState(sessionId, newState);
  return newState;
};

// Get voters who have already voted (for display: remove from name wall)
export const getVoterNames = (state: Top3State): string[] => {
  const votes = state?.currentQuestion?.votes;
  return Array.isArray(votes) ? votes.map((v) => v.voterName) : [];
};

// Check if a specific player has voted
export const hasPlayerVoted = (state: Top3State, playerId: string, playerName?: string): boolean => {
  const votes = state?.currentQuestion?.votes;
  if (!Array.isArray(votes)) return false;
  return votes.some((v) => {
    if (playerId && v.voterId === playerId) return true;
    if (playerName && playerName !== 'Speler' && v.voterName === playerName) return true;
    return false;
  });
};
