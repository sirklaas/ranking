'use client';

import { useEffect, useRef, useState } from 'react';
import { grade, worst } from '@/lib/healthCore.mjs';

export type Grade = 'ok' | 'busy' | 'bad';
export interface HealthSample {
  t: number;
  rtt: number | null;
  overall: Grade;
}

export interface HealthApiPayload {
  at: string;
  server: {
    eventLoopLagMs: number;
    rssMb: number;
    heapMb: number;
    load1: number;
    cpus: number;
    reqPerSec: number;
    pollsPerSec: number;
    notModifiedShare: number | null;
    clientsSeen60s: number;
    clientsWifi60s: number;
    clientsMobile60s: number;
    clientsPeak5m: number;
    uptimeS: number;
  };
  pocketbase: {
    ok: boolean;
    pingMs: number | null;
    p95Ms: number | null;
    failures1m: number;
    failedWrites1m: number;
  };
  phones: {
    joined: number;
    seen60s: number;
    wifi: number;
    mobile: number;
    peak5m: number;
    activeRatio: number | null;
  };
  grades: {
    server: Grade;
    pocketbase: Grade;
    phones: Grade;
  };
}

export interface HealthView {
  rttMs: number | null;
  jitterMs: number | null;
  failedPings: number; // out of last 10
  connection: string;
  wifi: Grade;
  server: Grade;
  pocketbase: Grade;
  phones: Grade;
  overall: Grade;
  data: HealthApiPayload | null;
  history: HealthSample[];
}

const EMPTY: HealthView = {
  rttMs: null,
  jitterMs: null,
  failedPings: 0,
  connection: '',
  wifi: 'ok',
  server: 'ok',
  pocketbase: 'ok',
  phones: 'ok',
  overall: 'ok',
  data: null,
  history: [],
};

/**
 * Pings /api/health every 3 s from the Presenter MacBook (also recording the venue Wi-Fi IP
 * so the server can accurately classify connected phones into local Wi-Fi vs mobile data).
 */
export function useHealth(sessionId?: string | null, enabled = true): HealthView {
  const [view, setView] = useState<HealthView>(EMPTY);
  const history = useRef<HealthSample[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;

    async function tick() {
      const started = performance.now();
      let body: HealthApiPayload | null = null;
      let rtt: number | null = null;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 2500);
      try {
        const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
        const res = await fetch(`/api/health${qs}`, { cache: 'no-store', signal: ctl.signal });
        if (res.ok) {
          body = (await res.json()) as HealthApiPayload;
          rtt = Math.round(performance.now() - started);
        }
      } catch {
        // timeout / offline
      } finally {
        clearTimeout(timer);
      }
      if (stopped) return;

      const last10Before = [...history.current, { t: Date.now(), rtt, overall: 'ok' as Grade }].slice(-10);
      const failedPings = last10Before.filter((s) => s.rtt === null).length;
      const rtts = last10Before.map((s) => s.rtt).filter((v): v is number => v !== null);
      const avg = rtts.length ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null;
      const jitter =
        rtts.length > 1
          ? Math.round(rtts.slice(1).reduce((acc, v, i) => acc + Math.abs(v - rtts[i]), 0) / (rtts.length - 1))
          : null;
      const wifi: Grade =
        failedPings >= 3
          ? 'bad'
          : failedPings >= 1
          ? 'busy'
          : (worst([grade('rttMs', avg) as Grade, grade('rttMs', jitter === null ? 0 : jitter * 2) as Grade]) as Grade);

      const g = body?.grades;
      const server: Grade = g ? g.server : 'bad';
      const pocketbase: Grade = g ? g.pocketbase : 'bad';
      const phones: Grade = g ? g.phones : 'ok';
      const overall = worst([wifi, server, pocketbase, phones]) as Grade;

      history.current = [...history.current, { t: Date.now(), rtt, overall }].slice(-60);

      const conn = (navigator as unknown as { connection?: { effectiveType?: string } }).connection;
      const connection = conn?.effectiveType ? String(conn.effectiveType) : '';

      setView({
        rttMs: avg,
        jitterMs: jitter,
        failedPings,
        connection,
        wifi,
        server,
        pocketbase,
        phones,
        overall,
        data: body,
        history: history.current,
      });
    }

    void tick();
    const t = setInterval(tick, 3000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [sessionId, enabled]);

  return view;
}
