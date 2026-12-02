import os from 'node:os';
import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks';
import {
  classifyPhoneNetwork,
  createPeak,
  createWindow,
  extractClientIp,
  grade,
  worst,
} from './healthCore.mjs';

type Win = ReturnType<typeof createWindow>;
interface ClientEntry {
  t: number;
  ip: string;
  hint: string;
}
interface Store {
  loop: IntervalHistogram;
  reqs: Win;
  polls: Win; // 1 = 304 Not Modified, 0 = 200 JSON body
  pb: Win;
  pbFails: Win;
  failedWrites: Win;
  clients: Map<string, ClientEntry>;
  presenterIp: string;
  presenterIpAt: number;
  peakClients: ReturnType<typeof createPeak>;
  started: number;
}

const g = globalThis as unknown as { __rankingMetrics?: Store };

function store(): Store {
  if (!g.__rankingMetrics) {
    const loop = monitorEventLoopDelay({ resolution: 20 });
    loop.enable();
    g.__rankingMetrics = {
      loop,
      reqs: createWindow(10_000),
      polls: createWindow(15_000),
      pb: createWindow(60_000),
      pbFails: createWindow(60_000),
      failedWrites: createWindow(60_000),
      clients: new Map(),
      presenterIp: '',
      presenterIpAt: 0,
      peakClients: createPeak(5 * 60_000),
      started: Date.now(),
    };
  }
  return g.__rankingMetrics;
}

export { extractClientIp };

export function notePresenterIp(ip?: string | null) {
  if (!ip) return;
  const s = store();
  s.presenterIp = String(ip).slice(0, 64);
  s.presenterIpAt = Date.now();
}

export function noteRequest(
  kind: string,
  ms: number,
  status: number,
  client?: string | null,
  netHint?: string | null,
  ip?: string | null
) {
  const s = store();
  s.reqs.add(ms);
  if (kind === 'phone-poll') {
    s.polls.add(status === 304 ? 1 : 0);
    if (client) {
      const now = Date.now();
      const key = client.slice(0, 40);
      const prev = s.clients.get(key);
      s.clients.set(key, {
        t: now,
        ip: ip || prev?.ip || '',
        hint: netHint || prev?.hint || '',
      });
      if (s.clients.size > 2000) {
        for (const [k, entry] of s.clients) {
          if (now - entry.t > 60_000) s.clients.delete(k);
        }
      }
    }
  }
}

export function notePbCall(ms: number, ok: boolean) {
  const s = store();
  (ok ? s.pb : s.pbFails).add(ms);
}

export function noteWriteFailure() {
  store().failedWrites.add(1);
}

export function snapshotMetrics() {
  const s = store();
  const lagMs = Math.max(0, Math.round(s.loop.percentile(99) / 1e6));
  s.loop.reset();
  const mem = process.memoryUsage();
  const now = Date.now();
  const activeClients = [...s.clients.values()].filter((c) => now - c.t < 60_000);
  const clientsSeen60s = activeClients.length;
  const activePresenterIp = now - s.presenterIpAt < 5 * 60_000 ? s.presenterIp : '';
  let clientsWifi60s = 0;
  let clientsMobile60s = 0;
  for (const c of activeClients) {
    const kind = classifyPhoneNetwork(c, activePresenterIp);
    if (kind === 'wifi') clientsWifi60s += 1;
    else if (kind === 'mobile') clientsMobile60s += 1;
  }
  const polls = s.polls.values();
  s.peakClients.add(clientsSeen60s, now);
  const peak5m = s.peakClients.max(now);
  const pbP95Ms = s.pb.p95();
  const failedWrites1m = s.failedWrites.count();
  const rssMb = Math.round(mem.rss / 1048576);

  const grades = [
    grade('eventLoopLagMs', lagMs),
    grade('rssMb', rssMb),
    grade('failedWrites1m', failedWrites1m),
  ];
  if (pbP95Ms !== null) grades.push(grade('pbPingMs', pbP95Ms));
  if (peak5m >= 4) grades.push(grade('activeRatio', clientsSeen60s / peak5m));

  return {
    overall: worst(grades),
    eventLoopLagMs: lagMs,
    rssMb,
    heapMb: Math.round(mem.heapUsed / 1048576),
    load1: Number(os.loadavg()[0].toFixed(2)),
    cpus: os.cpus().length,
    reqPerSec: Number(s.reqs.rate().toFixed(1)),
    pollsPerSec: Number(s.polls.rate().toFixed(1)),
    notModifiedShare: polls.length ? Number((polls.filter((v) => v === 1).length / polls.length).toFixed(2)) : null,
    clientsSeen60s,
    clientsWifi60s,
    clientsMobile60s,
    clientsPeak5m: peak5m,
    uptimeS: Math.round(process.uptime()),
    pbP95Ms,
    pbFailures1m: s.pbFails.count(),
    failedWrites1m,
  };
}
