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

const COLLECTION = 'krakende_votes';

// ── Server-side cache (3s TTL, invalidated immediately on write) ─────────────
const cache = new Map<string, { data: unknown[]; ts: number }>();
const CACHE_TTL = 3000;

function sanitizePbFilterValue(val: unknown): string {
  return String(val || '').replace(/["\\]/g, '');
}

function getCached(key: string): unknown[] | null {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.ts < CACHE_TTL) return entry.data;
  return null;
}
function setCache(key: string, data: unknown[]) {
  cache.set(key, { data, ts: Date.now() });
}
function invalidateCache(sessionId: string) {
  for (const k of cache.keys()) {
    if (k.startsWith(sessionId)) cache.delete(k);
  }
}

/**
 * POST — deterministic idempotent upsert per (session_id, fase, player_id).
 * Serialized per session so retries and double-taps never insert duplicate rows.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = sanitizePbFilterValue(body.sessionId);
    const playerId = sanitizePbFilterValue(body.playerId);
    const playerName = String(body.playerName || 'Speler');
    const teamNumber = Number(body.teamNumber) || 0;
    const traitId = sanitizePbFilterValue(body.traitId);
    const fase = sanitizePbFilterValue(body.fase);

    if (!sessionId || !playerId || !traitId || (fase !== 'positive' && fase !== 'negative')) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey
        ? body.idempotencyKey
        : buildVoteIdempotencyKey(sessionId, `krakende:${fase}`, playerId);

    return await withSessionMutation(`${sessionId}:krakende`, async () => {
      const pb = await getServerPocketBase();

      // Verify Krakende round is still accepting votes for this polarity if session state exists
      try {
        const session = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
        if (session?.krakende_state) {
          const kState =
            typeof session.krakende_state === 'string'
              ? JSON.parse(session.krakende_state)
              : session.krakende_state;
          const expectedPhase = `${fase}-voting`;
          if (kState?.phase && kState.phase !== expectedPhase) {
            // Check if this exact player already voted — if so, acknowledge idempotently!
            const existing = await pb.collection(COLLECTION).getFullList({
              filter: `session_id = "${sessionId}" && player_id = "${playerId}" && fase = "${fase}"`,
              $autoCancel: false,
            });
            if (existing.length > 0) {
              return NextResponse.json({
                success: true,
                deduplicated: true,
                idempotencyKey,
                vote: existing[0],
              });
            }
            return NextResponse.json(
              {
                success: false,
                closed: true,
                error: 'Deze stemronde is gesloten.',
              },
              { status: 409 }
            );
          }
        }
      } catch {
        // Proceed if session lookup is unavailable
      }

      const { record, deduplicated } = await upsertCollectionVote(pb.collection(COLLECTION), {
        filter: `session_id = "${sessionId}" && player_id = "${playerId}" && fase = "${fase}"`,
        createData: {
          session_id: sessionId,
          player_id: playerId,
          player_name: playerName,
          team_number: teamNumber,
          trait_id: traitId,
          fase,
        },
        updateData: {
          trait_id: traitId,
          player_name: playerName,
          team_number: teamNumber,
        },
      });

      invalidateCache(sessionId);
      return NextResponse.json({
        success: true,
        deduplicated,
        idempotencyKey,
        vote: record,
      });
    });
  } catch (error) {
    console.error('[krakende-vote] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to submit vote' }, { status: 500 });
  }
}

/**
 * GET — retrieve deduplicated votes for a session (optionally filtered by fase).
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const sessionId = sanitizePbFilterValue(url.searchParams.get('sessionId'));
    const fase = sanitizePbFilterValue(url.searchParams.get('fase'));

    if (!sessionId) {
      return NextResponse.json({ success: false, error: 'Missing sessionId' }, { status: 400 });
    }

    const cacheKey = `${sessionId}:${fase || 'all'}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return NextResponse.json({ success: true, votes: cached });
    }

    const pb = await getServerPocketBase();
    let filter = `session_id = "${sessionId}"`;
    if (fase) filter += ` && fase = "${fase}"`;

    const rawVotes = await pb.collection(COLLECTION).getFullList({
      filter,
      $autoCancel: false,
    });

    // Deduplicate per (fase, player_id) so tallies are always exact
    const votes = fase
      ? dedupeVotesByPlayer(rawVotes, 'player_id')
      : (() => {
          const map = new Map<string, unknown>();
          for (const v of rawVotes) {
            const key = `${v.fase || ''}:${v.player_id || v.id}`;
            map.set(key, v);
          }
          return Array.from(map.values());
        })();

    setCache(cacheKey, votes);
    return NextResponse.json({ success: true, votes });
  } catch (error) {
    console.error('[krakende-vote] GET Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to get votes' }, { status: 500 });
  }
}

/**
 * DELETE — clear all votes for a session (used on reset/start).
 */
export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const sessionId = sanitizePbFilterValue(url.searchParams.get('sessionId'));

    if (!sessionId) {
      return NextResponse.json({ success: false, error: 'Missing sessionId' }, { status: 400 });
    }

    return await withSessionMutation(`${sessionId}:krakende`, async () => {
      const pb = await getServerPocketBase();
      const existing = await pb.collection(COLLECTION).getFullList({
        filter: `session_id = "${sessionId}"`,
        $autoCancel: false,
      });

      for (let i = 0; i < existing.length; i += 5) {
        const batch = existing.slice(i, i + 5);
        await Promise.all(
          batch.map((v) => pb.collection(COLLECTION).delete(v.id, { $autoCancel: false }).catch(() => {}))
        );
        if (i + 5 < existing.length) await new Promise((r) => setTimeout(r, 100));
      }

      invalidateCache(sessionId);
      return NextResponse.json({ success: true, deleted: existing.length });
    });
  } catch (error) {
    console.error('[krakende-vote] DELETE Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to clear votes' }, { status: 500 });
  }
}
