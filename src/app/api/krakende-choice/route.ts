import { NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import { withSessionMutation } from '@/lib/sessionMutation.mjs';
import { invalidateSessionCache } from '@/lib/sessionCache.mjs';
import type { KrakendeState } from '@/modules/krakende-karakters/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!body?.sessionId) {
    return NextResponse.json({ success: false, error: 'Missing sessionId' }, { status: 400 });
  }
  return withSessionMutation(body.sessionId, () => processChoice(body));
}

async function processChoice(body: Record<string, unknown>) {
  try {
    const sessionId = String(body.sessionId || '');
    const playerId = String(body.playerId || '');
    const playerName = String(body.playerName || 'Speler');
    const teamNumber = Number(body.teamNumber) || 0;
    const traitId = String(body.traitId || '');

    if (!sessionId || !playerId || !traitId) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const pb = await getServerPocketBase();
    if (!pb) throw new Error('PocketBase not initialized on server');

    const session = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
    const krakendeState: KrakendeState | null = session.krakende_state
      ? typeof session.krakende_state === 'string'
        ? JSON.parse(session.krakende_state)
        : session.krakende_state
      : null;

    if (!krakendeState) {
      return NextResponse.json({ success: false, error: 'Krakende state not initialized' }, { status: 409 });
    }

    const isPositive = krakendeState.phase === 'positive-voting';
    const isNegative = krakendeState.phase === 'negative-voting';
    if (!isPositive && !isNegative) {
      return NextResponse.json({ success: false, closed: true, error: 'Stemronde is gesloten.' }, { status: 409 });
    }

    const updatedSubmissions = [...(krakendeState.submissions || [])];
    const existingIndex = updatedSubmissions.findIndex((s) => s.playerId === playerId);

    if (existingIndex >= 0) {
      updatedSubmissions[existingIndex] = {
        ...updatedSubmissions[existingIndex],
        playerName,
        teamNumber,
        [isPositive ? 'positiveTrait' : 'negativeTrait']: traitId,
        timestamp: Date.now(),
      };
    } else {
      updatedSubmissions.push({
        playerId,
        playerName,
        teamNumber,
        [isPositive ? 'positiveTrait' : 'negativeTrait']: traitId,
        timestamp: Date.now(),
      });
    }

    const newState: KrakendeState = {
      ...krakendeState,
      submissions: updatedSubmissions,
    };

    await pb.collection('ranking').update(
      sessionId,
      { krakende_state: JSON.stringify(newState) },
      { $autoCancel: false }
    );

    invalidateSessionCache(sessionId);
    return NextResponse.json({ success: true, state: newState });
  } catch (error) {
    console.error('[krakende-choice] API Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process krakende choice' }, { status: 500 });
  }
}
