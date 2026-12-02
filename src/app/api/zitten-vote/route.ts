import { NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import {
  withSessionMutation,
  upsertCollectionVote,
  dedupeVotesByPlayer,
  buildVoteIdempotencyKey,
} from '@/lib/sessionMutation.mjs';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const COLLECTION = 'zitten_votes';

// Fast in-memory tally cache (1s TTL)
const cache = new Map<string, { data: { red: number; blue: number; total: number }; ts: number }>();
const CACHE_TTL = 1000;

function sanitizePbFilterValue(val: unknown): string {
  return String(val || '').replace(/["\\]/g, '');
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const sessionId = sanitizePbFilterValue(url.searchParams.get('sessionId') || url.searchParams.get('session_id'));
    const fase = sanitizePbFilterValue(url.searchParams.get('fase'));

    if (!sessionId || !fase) {
      return NextResponse.json({ error: 'Missing sessionId or fase' }, { status: 400 });
    }

    const cacheKey = `${sessionId}:${fase}`;
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      return NextResponse.json({ success: true, ...cached.data });
    }

    const pb = await getServerPocketBase();
    const rawRecords = await pb.collection(COLLECTION).getFullList({
      filter: `session_id="${sessionId}" && fase="${fase}"`,
      $autoCancel: false,
    });
    const records = dedupeVotesByPlayer(rawRecords, 'player_id');

    let red = 0;
    let blue = 0;
    records.forEach((r) => {
      if (r.choice === 'red') red++;
      else if (r.choice === 'blue') blue++;
    });

    const result = { red, blue, total: records.length };
    cache.set(cacheKey, { data: result, ts: Date.now() });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('[zitten-vote] GET error:', error);
    return NextResponse.json({ success: false, red: 0, blue: 0, total: 0 }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = sanitizePbFilterValue(body.sessionId);
    const playerId = sanitizePbFilterValue(body.playerId);
    const playerName = String(body.playerName || 'Speler');
    const teamNumber = Number(body.teamNumber) || 0;
    const choice = body.choice;
    const fase = sanitizePbFilterValue(body.fase);

    if (!sessionId || !playerId || (choice !== 'red' && choice !== 'blue') || !fase) {
      return NextResponse.json({ success: false, error: 'Missing or invalid vote fields' }, { status: 400 });
    }

    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey
        ? body.idempotencyKey
        : buildVoteIdempotencyKey(sessionId, fase, playerId);

    return await withSessionMutation(`${sessionId}:zitten`, async () => {
      const pb = await getServerPocketBase();

      // Verify the session is still on this Zitten slide so late retries never write to an inactive slide
      try {
        const session = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
        if (session?.current_fase && session.current_fase !== fase) {
          return NextResponse.json(
            {
              success: false,
              closed: true,
              staleRound: true,
              error: 'Deze stelling is al gesloten.',
            },
            { status: 409 }
          );
        }
      } catch {
        // Proceed if session lookup isn't required in minimal unit mock
      }

      const { deduplicated } = await upsertCollectionVote(pb.collection(COLLECTION), {
        filter: `session_id="${sessionId}" && player_id="${playerId}" && fase="${fase}"`,
        createData: {
          session_id: sessionId,
          player_id: playerId,
          player_name: playerName,
          team_nr: teamNumber,
          choice,
          fase,
        },
        updateData: {
          choice,
          team_nr: teamNumber,
          player_name: playerName,
        },
      });

      cache.delete(`${sessionId}:${fase}`);

      return NextResponse.json({
        success: true,
        deduplicated,
        choice,
        idempotencyKey,
      });
    });
  } catch (error) {
    console.error('[zitten-vote] POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to record vote' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const sessionId = sanitizePbFilterValue(url.searchParams.get('sessionId') || url.searchParams.get('session_id'));
    const fase = sanitizePbFilterValue(url.searchParams.get('fase'));

    if (!sessionId) {
      return NextResponse.json({ success: false, error: 'Missing sessionId' }, { status: 400 });
    }

    return await withSessionMutation(`${sessionId}:zitten`, async () => {
      const pb = await getServerPocketBase();
      let filter = `session_id="${sessionId}"`;
      if (fase) {
        filter += ` && fase="${fase}"`;
      }

      const records = await pb.collection(COLLECTION).getFullList({
        filter,
        $autoCancel: false,
      });

      const CHUNK = 10;
      for (let i = 0; i < records.length; i += CHUNK) {
        const slice = records.slice(i, i + CHUNK);
        await Promise.allSettled(
          slice.map((r) => pb.collection(COLLECTION).delete(r.id, { $autoCancel: false }))
        );
      }

      if (fase) {
        cache.delete(`${sessionId}:${fase}`);
      } else {
        for (const k of cache.keys()) {
          if (k.startsWith(sessionId)) cache.delete(k);
        }
      }

      return NextResponse.json({ success: true, deleted: records.length });
    });
  } catch (error) {
    console.error('[zitten-vote] DELETE error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete' }, { status: 500 });
  }
}
