import { NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import { withSessionMutation, applyTopVote } from '@/lib/sessionMutation.mjs';
import { invalidateSessionCache } from '@/lib/sessionCache.mjs';
import type { Top3State } from '@/modules/top3/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!body?.sessionId) {
    return NextResponse.json({ success: false, error: 'Missing sessionId' }, { status: 400 });
  }
  return withSessionMutation(body.sessionId, () => processVote(body));
}

async function processVote(body: Record<string, unknown>) {
  try {
    const sessionId = String(body.sessionId || '');
    const voterId = String(body.voterId || '');
    const chosenPlayerId = String(body.chosenPlayerId || '');

    if (!sessionId || !voterId || !chosenPlayerId) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const pb = await getServerPocketBase();
    if (!pb) throw new Error('PocketBase not initialized on server');

    const maxRetries = 6;
    let lastError: Error | null = null;

    for (let i = 0; i < maxRetries; i++) {
      try {
        const session = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
        const outcome = applyTopVote(session.top3_state, session.current_fase, body, { kind: 'top3' });

        if (!outcome.ok) {
          return NextResponse.json(
            {
              success: false,
              closed: Boolean(outcome.closed),
              staleRound: Boolean(outcome.staleRound),
              error: outcome.error,
              state: outcome.state,
            },
            { status: outcome.status || 409 }
          );
        }

        if (!outcome.mutated) {
          return NextResponse.json({
            success: true,
            deduplicated: true,
            idempotencyKey: outcome.idempotencyKey,
            state: outcome.state,
          });
        }

        const expectedCount = outcome.state.currentQuestion.votes.length;
        await pb.collection('ranking').update(
          sessionId,
          { top3_state: JSON.stringify(outcome.state) },
          { $autoCancel: false }
        );

        const verifySession = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
        const verifyState: Top3State =
          typeof verifySession.top3_state === 'string'
            ? JSON.parse(verifySession.top3_state)
            : verifySession.top3_state;

        const verifiedVotes = verifyState?.currentQuestion?.votes || [];
        const voterName = String(body.voterName || '');
        const containsOurVote = verifiedVotes.some(
          (v) => v.voterId === voterId || (voterName && voterName !== 'Speler' && v.voterName === voterName)
        );

        if (!containsOurVote || verifiedVotes.length < expectedCount) {
          throw new Error('Concurrent vote write collision detected');
        }

        invalidateSessionCache(sessionId);
        return NextResponse.json({
          success: true,
          deduplicated: false,
          idempotencyKey: outcome.idempotencyKey,
          state: verifyState,
        });
      } catch (err: unknown) {
        lastError = err instanceof Error ? err : new Error(String(err));
        await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
      }
    }

    throw lastError || new Error('Failed to update Top3 state after max retries');
  } catch (error) {
    console.error('[top3-vote] API Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process top3 vote' }, { status: 500 });
  }
}
