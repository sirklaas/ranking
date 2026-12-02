'use client';

import { useEffect, useMemo } from 'react';
import { GRADE_COLOR } from './HealthChip';
import type { Grade, HealthView } from './useHealth';
import type { RankingSession } from '@/types';
import { teamService } from '@/lib/pocketbase';
import { showIdFromHeadings } from '../../../rankingengine/packs.ts';
import { safeJsonParse } from '@/lib/jsonUtils';

const TEAM_COLORS: Record<number, string> = {
  1: '#36e4e8',
  2: '#ffc857',
  3: '#ff2d86',
  4: '#8b5cf6',
  5: '#10b981',
  6: '#f97316',
  7: '#38bdf8',
  8: '#fb7185',
};

function Tile({
  title,
  children,
  className = '',
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl bg-[#ffffff0d] border border-[#ffffff1a] p-3 min-h-0 overflow-hidden flex flex-col ${className}`}
    >
      <h3 className="uppercase tracking-[0.14em] text-[#ffc857] text-xs font-bold mb-2">{title}</h3>
      <div className="flex-1 min-h-0">{children}</div>
    </section>
  );
}

function Spark({ history }: { history: HealthView['history'] }) {
  const pts = history.map((h) => h.rtt);
  const max = Math.max(200, ...pts.map((v) => v ?? 0));
  const w = 120;
  const h = 24;
  const d = pts
    .map(
      (v, i) =>
        `${i ? 'L' : 'M'}${(i / Math.max(1, pts.length - 1)) * w},${v === null ? h : h - (v / max) * h}`
    )
    .join(' ');
  return (
    <svg width={w} height={h} className="shrink-0">
      <path d={d} fill="none" stroke="#36e4e8" strokeWidth="1.5" />
    </svg>
  );
}

function HealthCell({
  name,
  grade,
  lines,
  spark,
}: {
  name: string;
  grade: Grade;
  lines: string[];
  spark?: React.ReactNode;
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-lg px-3 py-2 bg-[#0b1638] border"
      style={{ borderColor: GRADE_COLOR[grade] }}
    >
      <i
        className="w-3 h-3 rounded-full shrink-0"
        style={{ background: GRADE_COLOR[grade], boxShadow: `0 0 10px ${GRADE_COLOR[grade]}` }}
      />
      <div className="min-w-0 flex-1">
        <div className="uppercase tracking-[0.14em] text-xs font-bold text-[#e9dfc2]">{name}</div>
        <div className="text-[11px] text-[#a99f86] truncate">{lines.join(' · ')}</div>
      </div>
      {spark}
    </div>
  );
}

function Timeline({ history }: { history: HealthView['history'] }) {
  if (history.length < 2) {
    return <span className="text-[#a99f86] text-sm">Verzamelt latency-metingen (elke 3 s)…</span>;
  }
  const w = 600;
  const h = 90;
  const pad = 6;
  const t0 = history[0].t;
  const t1 = history[history.length - 1].t;
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (w - 2 * pad);
  const max = Math.max(200, ...history.map((p) => p.rtt ?? 0));
  const y = (v: number | null) => h - pad - ((v ?? 0) / max) * (h - 2 * pad - 10);
  const line = history
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.rtt).toFixed(1)}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" preserveAspectRatio="none">
      <path d={line} fill="none" stroke="#ffffff55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {history.map((p) => (
        <circle
          key={p.t}
          cx={x(p.t)}
          cy={y(p.rtt)}
          r="2.6"
          fill={GRADE_COLOR[p.overall] ?? '#36e4e8'}
        />
      ))}
    </svg>
  );
}

export interface DashboardOverlayProps {
  session: RankingSession;
  health: HealthView;
  currentFase: string;
  gameTime: string;
  mediaOrigin: string;
  photoAppDisabled: boolean;
  cueSyncState: {
    pendingCount: number;
    syncing: boolean;
    lastError: string | null;
    lastAckedVersion: number;
    staleServer: boolean;
  };
  voteTelemetry: {
    label: string;
    received: number;
    expected: number;
    detail: string | null;
  } | null;
  onClose: () => void;
}

/** Presenter-laptop Dashboard Overlay (ported from /pub). Fixed grid, never scrolls. */
export default function DashboardOverlay({
  session,
  health,
  currentFase,
  gameTime,
  mediaOrigin,
  photoAppDisabled,
  cueSyncState,
  voteTelemetry,
  onClose,
}: DashboardOverlayProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const d = health.data;
  const showId = showIdFromHeadings(session.headings);

  const teamRows = useMemo(() => {
    const nrTeams = Math.max(1, session.nr_teams || 4);
    const allNames = teamService.parsePlayerNames(session.playernames || '');
    const assigned = teamService.generateTeamAssignments(allNames, nrTeams);
    const rawJoined = (session as unknown as Record<string, unknown>).joined_players;
    const joinedArr: string[] = Array.isArray(rawJoined)
      ? rawJoined
      : rawJoined && typeof rawJoined === 'object'
      ? Object.keys(rawJoined)
      : [];
    const joinedSet = new Set(joinedArr.map((n) => String(n).trim().toLowerCase()));

    const rawLeaders = (session as unknown as Record<string, unknown>).teamleaders;
    const leadersObj =
      typeof rawLeaders === 'string'
        ? safeJsonParse<Record<string, Record<string, number>>>(rawLeaders)
        : (rawLeaders as Record<string, Record<string, number>> | undefined);

    return Array.from({ length: nrTeams }, (_, i) => {
      const teamNum = i + 1;
      const members = assigned[teamNum] || [];
      const joinedCount = members.filter((m) => joinedSet.has(m.trim().toLowerCase())).length;
      const votes = leadersObj?.[`team_${teamNum}`] || {};
      let leader = '';
      let maxV = 0;
      for (const [name, cnt] of Object.entries(votes)) {
        const n = Number(cnt) || 0;
        if (n > maxV) {
          maxV = n;
          leader = name;
        }
      }
      return {
        teamNum,
        roster: members.length,
        joined: joinedCount,
        leader,
        leaderVotes: maxV,
      };
    });
  }, [session]);

  const totalRoster = teamRows.reduce((acc, r) => acc + r.roster, 0);
  const totalJoined = teamRows.reduce((acc, r) => acc + r.joined, 0);
  const notModPct =
    d?.server?.notModifiedShare != null ? `${Math.round(d.server.notModifiedShare * 100)}% 304` : '–';

  return (
    <div
      data-testid="presenter-dashboard-overlay"
      className="fixed inset-0 z-[100] bg-[#0b1638] text-[#f4e9cf] flex flex-col p-4 gap-3 overflow-hidden"
      style={{ fontFamily: '"Barlow Semi Condensed", sans-serif' }}
    >
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="uppercase tracking-[0.16em] text-[#ffc857] text-lg font-extrabold">
          Dashboard · {session.showname || 'Ranking Show'}
        </h2>
        <span className="text-xs px-2.5 py-1 rounded-full bg-[#ffffff12] border border-white/15 uppercase font-bold text-[#36e4e8]">
          {showId}
        </span>
        <span className="text-xs text-[#a99f86]">
          Fase <b className="text-[#f4e9cf]">{currentFase}</b> · {totalJoined}/{totalRoster} aangemeld ·
          speeltijd <b className="text-[#ffc857]">{gameTime}</b>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#16296a] hover:bg-[#1f3685] border border-[#ffffff22] cursor-pointer"
        >
          Sluiten (D / Esc)
        </button>
      </header>

      {/* Prominent Connected Phones Breakdown (Local Wi-Fi vs Mobile Data) */}
      <div
        data-testid="dashboard-phones-breakdown"
        className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 bg-[#ffffff0d] border border-[#ffffff1a] text-xs font-semibold"
      >
        <span className="uppercase tracking-[0.14em] text-[#ffc857] font-bold">
          Phones connected:
        </span>
        <span className="text-sm font-black tabular-nums text-[#f4e9cf]">
          {d?.phones?.seen60s ?? 0}
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-[#36e4e8]/15 border border-[#36e4e8]/40 text-[#36e4e8] tabular-nums">
          [ on local wifi : {d?.phones?.wifi ?? 0} ]
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-[#ffc857]/15 border border-[#ffc857]/40 text-[#ffc857] tabular-nums">
          [ on mobile data : {d?.phones?.mobile ?? 0} ]
        </span>
        <span className="ml-auto text-[11px] text-[#a99f86] tabular-nums">
          piek 5m: {d?.phones?.peak5m ?? 0} · ingelogd: {d?.phones?.joined ?? totalJoined}
        </span>
      </div>

      {/* 3 Health Cells (Wifi, Server, PocketBase) */}
      <div className="grid grid-cols-3 gap-3">
        <HealthCell
          name="Wifi"
          grade={health.wifi}
          lines={[
            `${health.rttMs ?? '–'} ms`,
            `jitter ${health.jitterMs ?? '–'} ms`,
            `${health.failedPings}/10 lost`,
            d
              ? `${d.phones.seen60s} phones (${d.phones.wifi} wifi · ${d.phones.mobile} mobile)`
              : '',
          ].filter(Boolean)}
          spark={<Spark history={health.history} />}
        />
        <HealthCell
          name="Server"
          grade={health.server}
          lines={
            d
              ? [
                  `loop lag ${d.server.eventLoopLagMs} ms`,
                  `${d.server.rssMb} MB`,
                  `${d.server.reqPerSec} req/s`,
                  `${d.server.pollsPerSec} polls/s (${notModPct})`,
                  `load ${d.server.load1}`,
                ]
              : ['geen antwoord']
          }
        />
        <HealthCell
          name="PocketBase"
          grade={health.pocketbase}
          lines={
            d
              ? [
                  `ping ${d.pocketbase.pingMs ?? '–'} ms`,
                  `p95 ${d.pocketbase.p95Ms ?? '–'} ms`,
                  `${d.pocketbase.failures1m} probe fouten/min`,
                  `${d.pocketbase.failedWrites1m} schrijffouten/min`,
                ]
              : ['geen antwoord']
          }
        />
      </div>

      {/* Middle 3-column live show telemetry grid */}
      <div className="grid grid-cols-[1.35fr_1fr_1fr] gap-3 flex-1 min-h-0">
        <Tile title="Teams & Aanmeldingen">
          <div className="flex flex-col gap-2 h-full justify-center">
            {teamRows.map((t) => {
              const pct = t.roster > 0 ? Math.min(100, Math.round((t.joined / t.roster) * 100)) : 0;
              return (
                <div key={t.teamNum} className="flex items-center gap-2 text-sm">
                  <span className="w-16 font-bold truncate">Team {t.teamNum}</span>
                  <div className="flex-1 h-4 rounded-full bg-[#ffffff12] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        background: TEAM_COLORS[t.teamNum] || '#ffc857',
                      }}
                    />
                  </div>
                  <span className="w-14 text-right tabular-nums text-xs">
                    {t.joined}/{t.roster}
                  </span>
                  <span className="w-32 text-right truncate text-xs text-[#ffc857]">
                    {t.leader ? `👑 ${t.leader}` : '–'}
                  </span>
                </div>
              );
            })}
          </div>
        </Tile>

        <Tile title="Huidige Ronde & Stemmen">
          <div className="flex flex-col gap-2.5 text-sm h-full justify-center">
            <div className="flex justify-between border-b border-white/10 pb-1.5">
              <span className="text-[#a99f86]">Actieve fase</span>
              <span className="font-mono font-bold text-[#36e4e8]">{currentFase}</span>
            </div>
            <div className="flex justify-between border-b border-white/10 pb-1.5">
              <span className="text-[#a99f86]">{voteTelemetry?.label || 'Stemmen'}</span>
              <span className="font-mono font-extrabold text-[#ffc857]">
                {voteTelemetry
                  ? `${voteTelemetry.received} / ${voteTelemetry.expected || '–'}`
                  : '–'}
              </span>
            </div>
            {voteTelemetry?.detail && (
              <div className="flex justify-between border-b border-white/10 pb-1.5">
                <span className="text-[#a99f86]">Verdeling</span>
                <span className="font-bold">{voteTelemetry.detail}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#a99f86]">Cue-wachtrij</span>
              <span
                className="font-bold"
                style={{
                  color:
                    cueSyncState.lastError || cueSyncState.staleServer
                      ? GRADE_COLOR.bad
                      : cueSyncState.pendingCount > 0
                      ? GRADE_COLOR.busy
                      : GRADE_COLOR.ok,
                }}
              >
                {cueSyncState.lastError || cueSyncState.staleServer
                  ? `Offline (${cueSyncState.pendingCount} wachtend)`
                  : cueSyncState.pendingCount > 0
                  ? `Synct (${cueSyncState.pendingCount})`
                  : `All synced (v${cueSyncState.lastAckedVersion})`}
              </span>
            </div>
          </div>
        </Tile>

        <Tile title="Systeem & Media Status">
          <div className="flex flex-col gap-2 text-xs h-full justify-center">
            <div className="flex justify-between border-b border-white/10 pb-1.5">
              <span className="text-[#a99f86]">MacBook Media Helper</span>
              <span className="font-bold text-[#36e4e8]">
                {mediaOrigin ? `ACTIEF (${mediaOrigin})` : 'Server fallback'}
              </span>
            </div>
            <div className="flex justify-between border-b border-white/10 pb-1.5">
              <span className="text-[#a99f86]">Foto-app op telefoons</span>
              <span className={photoAppDisabled ? 'text-[#ff2d86] font-bold' : 'text-[#36e4e8] font-bold'}>
                {photoAppDisabled ? 'UITGESCHAKELD' : 'AAN'}
              </span>
            </div>
            <div className="flex justify-between border-b border-white/10 pb-1.5">
              <span className="text-[#a99f86]">304 Cache Efficiency</span>
              <span className="font-mono font-bold text-[#ffc857]">{notModPct}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#a99f86]">Sessie ID</span>
              <span className="font-mono text-[#f4e9cf]">{session.id}</span>
            </div>
          </div>
        </Tile>
      </div>

      {/* Bottom RTT Timeline */}
      <div className="h-[20vh] shrink-0">
        <Tile title="Presenter Round-Trip Latency (stippen = overall status)" className="h-full">
          <Timeline history={health.history} />
        </Tile>
      </div>
    </div>
  );
}
