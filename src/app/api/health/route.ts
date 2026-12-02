import { NextRequest, NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import { grade, worst } from '@/lib/healthCore.mjs';
import {
  extractClientIp,
  notePbCall,
  notePresenterIp,
  snapshotMetrics,
} from '@/lib/serverMetrics';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  notePresenterIp(extractClientIp(req.headers));
  const sessionId = (req.nextUrl.searchParams.get('sessionId') || '').trim();

  let pbOk = false;
  let pbPingMs: number | null = null;
  let joined = 0;

  const t0 = Date.now();
  try {
    const pb = await getServerPocketBase();
    if (sessionId) {
      const rec = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
      const rawJoined = rec?.joined_players;
      joined = Array.isArray(rawJoined)
        ? rawJoined.length
        : rawJoined && typeof rawJoined === 'object'
        ? Object.keys(rawJoined).length
        : 0;
    } else {
      await pb.health.check({ $autoCancel: false });
    }
    pbPingMs = Date.now() - t0;
    pbOk = true;
    notePbCall(pbPingMs, true);
  } catch {
    notePbCall(Date.now() - t0, false);
  }

  const server = snapshotMetrics();
  const activeRatio =
    server.clientsPeak5m >= 5
      ? Math.min(1, server.clientsSeen60s / server.clientsPeak5m)
      : null;

  const grades = {
    server: worst([
      grade('eventLoopLagMs', server.eventLoopLagMs),
      grade('rssMb', server.rssMb),
    ]),
    pocketbase: worst([
      pbOk ? grade('pbPingMs', pbPingMs) : 'bad',
      grade('failedWrites1m', server.failedWrites1m),
    ]),
    phones: activeRatio === null ? 'ok' : grade('activeRatio', activeRatio),
  };

  return NextResponse.json(
    {
      ...server,
      at: new Date().toISOString(),
      ok: worst([grades.server, grades.pocketbase]) !== 'bad',
      overall: worst([grades.server, grades.pocketbase, grades.phones]),
      pbPingMs,
      server,
      pocketbase: {
        ok: pbOk,
        pingMs: pbPingMs,
        p95Ms: server.pbP95Ms,
        failures1m: server.pbFailures1m,
        failedWrites1m: server.failedWrites1m,
      },
      phones: {
        joined,
        seen60s: server.clientsSeen60s,
        wifi: server.clientsWifi60s,
        mobile: server.clientsMobile60s,
        peak5m: server.clientsPeak5m,
        activeRatio,
      },
      grades,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
