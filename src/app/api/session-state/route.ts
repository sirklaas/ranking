import { NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import {
  getCachedSession,
  setCachedSession,
  invalidateSessionCache,
} from '@/lib/sessionCache.mjs';
import { getLatestAudienceSession } from '@/show/rehearsal.mjs';
import { withSessionMutation, addTeamLeaderVote } from '@/lib/sessionMutation.mjs';
import { extractCueVersion, stampHeadingsWithCueVersion } from '@/lib/cueSync.mjs';
import { buildCompactPhoneSession } from '@/lib/phonePayload.mjs';
import { extractClientIp, noteRequest, notePbCall, noteWriteFailure } from '@/lib/serverMetrics';
import {
  resetEndgameSession,
  createEmptyEndgameSession,
  syncEndgameSessionFromRecord,
} from '@/lib/endgameSession';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

// ── Server-side cache (1.5s TTL, shared across vote routes) ──────────────────
const CACHE_TTL = 1500;

/**
 * GET /api/session-state?id=<sessionId>
 * Returns full session record, cached server-side for 1.5s.
 */
export async function GET(req: Request) {
  const startedAt = Date.now();
  const url = new URL(req.url);
  const sessionId = url.searchParams.get('id');
  const view = url.searchParams.get('view');
  const clientId = url.searchParams.get('c');
  const netHint = url.searchParams.get('net');
  const clientIp = extractClientIp(req.headers);
  const clientEtag = url.searchParams.get('v') || req.headers.get('if-none-match');
  const playerId = url.searchParams.get('pid') || '';
  const playerName = url.searchParams.get('pname') || '';
  const includeRoster = url.searchParams.get('roster') !== '0';

  const respondRecord = (record: Record<string, unknown>, stale = false) => {
    if (view === 'phone') {
      const compact = buildCompactPhoneSession(record, { playerId, playerName, includeRoster });
      if (!stale && compact && clientEtag && clientEtag === compact.etag) {
        noteRequest('phone-poll', Date.now() - startedAt, 304, clientId, netHint, clientIp);
        return new Response(null, {
          status: 304,
          headers: {
            ETag: compact.etag,
            'Cache-Control': 'no-store',
          },
        });
      }
      noteRequest('phone-poll', Date.now() - startedAt, 200, clientId, netHint, clientIp);
      return NextResponse.json(
        {
          success: true,
          cueVersion: compact?.cueVersion ?? 0,
          etag: compact?.etag,
          ...(stale ? { stale: true } : {}),
          session: compact?.session ?? record,
        },
        {
          headers: {
            ...(compact?.etag ? { ETag: compact.etag } : {}),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    noteRequest('session-get', Date.now() - startedAt, 200, clientId);
    return NextResponse.json({
      success: true,
      cueVersion: extractCueVersion(record),
      ...(stale ? { stale: true } : {}),
      session: record,
    });
  };

  try {
    if (!sessionId) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }

    const freshCached = getCachedSession(sessionId, CACHE_TTL, false);
    if (freshCached) {
      return respondRecord(freshCached.data as Record<string, unknown>, false);
    }

    const pbStart = Date.now();
    const pb = await getServerPocketBase();
    let record;

    if (sessionId === 'latest') {
      record = await getLatestAudienceSession(pb.collection('ranking'));
      if (!record) return NextResponse.json({ error: 'No active session' }, { status: 404 });
    } else {
      record = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
    }
    notePbCall(Date.now() - pbStart, true);

    setCachedSession(record.id, record as unknown as Record<string, unknown>, {
      isLatest: sessionId === 'latest',
    });
    return respondRecord(record as unknown as Record<string, unknown>, false);
  } catch (error) {
    notePbCall(Date.now() - startedAt, false);
    console.error('[session-state] GET Error:', error);
    const staleCached = getCachedSession(sessionId, CACHE_TTL, true);
    if (staleCached) {
      return respondRecord(staleCached.data as Record<string, unknown>, true);
    }
    return NextResponse.json({ error: 'Failed to get session' }, { status: 500 });
  }
}

/**
 * PATCH /api/session-state
 * Body: { id: string, data: Record<string, unknown> }
 * Merges `data` into the session using server-side authenticated PocketBase.
 * Used for teamleader votes and other client-initiated writes that need auth.
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    let id = body.id;

    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }

    const pb = await getServerPocketBase();

    if (id === 'latest') {
      const record = await getLatestAudienceSession(pb.collection('ranking'));
      if (!record) return NextResponse.json({ error: 'No active session' }, { status: 404 });
      id = record.id;
    }

    return await withSessionMutation(id, async () => {
    if (body.action === 'vote_teamleader') {
      const current = await pb.collection('ranking').getOne(id, { $autoCancel: false });
      let teamleaders;
      try { teamleaders = addTeamLeaderVote(current, body); }
      catch { return NextResponse.json({ error: 'Ongeldige teamleiderstem.' }, { status: 400 }); }
      const session = await pb.collection('ranking').update(id, { teamleaders }, { $autoCancel: false });
      invalidateSessionCache(id);
      return NextResponse.json({ success: true, session });
    }
    // Specific action: A player claims/joins on their phone
    if (body.action === 'join_player' && body.playerName) {
      const current = await pb.collection('ranking').getOne(id, { $autoCancel: false });
      const existing: string[] = Array.isArray(current.joined_players)
        ? [...current.joined_players]
        : (typeof current.joined_players === 'object' && current.joined_players !== null
            ? Object.keys(current.joined_players)
            : []);

      if (!existing.includes(body.playerName)) {
        existing.push(body.playerName);
        const updated = await pb.collection('ranking').update(id, { joined_players: existing }, { $autoCancel: false });
        invalidateSessionCache(id);
        console.log(`[session-state] Player joined: "${body.playerName}", total joined: ${existing.length}`);
        return NextResponse.json({ success: true, session: updated });
      }
      return NextResponse.json({ success: true, session: current });
    }

    // Specific action: Reset all joined players and game data (e.g. on 01/01 / new run)
    if (body.action === 'reset_joined_players') {
      const freshEndgame = resetEndgameSession(id, 'trailer');
      const resetPayload: Record<string, unknown> = {
        joined_players: [],
        teamleaders: {},
        top3_state: {},
        top10_state: {},
        krakende_state: {},
        endgame_state: freshEndgame,
        ...(body.data || {})
      };
      const updated = await pb.collection('ranking').update(id, resetPayload, { $autoCancel: false });

      // Also wipe zitten_votes collection records for this session
      try {
        const zittenVotes = await pb.collection('zitten_votes').getFullList({
          filter: `session_id="${id}"`,
          $autoCancel: false,
        });
        for (const zv of zittenVotes) {
          await pb.collection('zitten_votes').delete(zv.id, { $autoCancel: false }).catch(() => {});
        }
      } catch (err) {
        console.warn('[session-state] Error clearing zitten_votes:', err);
      }

      invalidateSessionCache(id);
      console.log('[session-state] Reset game data (joined_players, teamleaders, module states, zitten_votes)');
      return NextResponse.json({ success: true, session: updated });
    }

    const data = { ...(body.data as Record<string, unknown>) };
    if (!body.data) {
      return NextResponse.json({ error: 'Missing data' }, { status: 400 });
    }

    const currentRecord = await pb.collection('ranking').getOne(id, { $autoCancel: false });
    const currentCueVersion = extractCueVersion(currentRecord);
    const incomingCueVersion =
      typeof body.cueVersion === 'number' && Number.isFinite(body.cueVersion)
        ? body.cueVersion
        : undefined;

    // Reject out-of-order / lower cueVersion writes so late retries never revert a newer phase or reopen a closed vote
    if (incomingCueVersion !== undefined && incomingCueVersion < currentCueVersion) {
      return NextResponse.json({
        success: true,
        ignoredStaleCue: true,
        cueVersion: currentCueVersion,
        session: currentRecord,
      });
    }

    const nextCueVersion =
      incomingCueVersion !== undefined
        ? Math.max(incomingCueVersion, currentCueVersion)
        : currentCueVersion + 1;

    data.headings = stampHeadingsWithCueVersion(
      data.headings !== undefined ? data.headings : currentRecord.headings,
      nextCueVersion,
      typeof body.cueTs === 'number' ? body.cueTs : Date.now()
    );

    // Automatically reset joined_players when entering 01/01
    if (data.current_fase === '01/01') {
      data.joined_players = [];
      data.teamleaders = {};
      data.endgame_state = createEmptyEndgameSession('trailer');
    }

    // Automatically delete counter data on each new slide in Zitten & Staan (07/*)
    if (typeof data.current_fase === 'string' && data.current_fase.startsWith('07/')) {
      try {
        const slideFase = data.current_fase;
        const oldVotes = await pb.collection('zitten_votes').getFullList({
          filter: `session_id="${id}" && fase="${slideFase}"`,
          $autoCancel: false,
        });
        for (const v of oldVotes) {
          await pb.collection('zitten_votes').delete(v.id, { $autoCancel: false }).catch(() => {});
        }
      } catch (err) {
        console.warn('[session-state] Error clearing slide zitten votes:', err);
      }
    }

    console.log('[session-state] PATCH input:', id, `v${nextCueVersion}`, JSON.stringify(data));

    const updated = await pb.collection('ranking').update(id, data, { $autoCancel: false });

    if (data.endgame_state !== undefined) {
      syncEndgameSessionFromRecord(id, data.endgame_state);
    }

    // Write-through cache: immediately update shared RAM cache with the fresh record
    setCachedSession(id, updated as unknown as Record<string, unknown>, { isLatest: false });

    return NextResponse.json({
      success: true,
      cueVersion: nextCueVersion,
      session: updated,
    });
    });
  } catch (error) {
    noteWriteFailure();
    console.error('[session-state] PATCH Error:', error);
    return NextResponse.json({ error: 'Failed to update session', detail: String(error) }, { status: 500 });
  }
}
