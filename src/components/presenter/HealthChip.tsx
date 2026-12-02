'use client';

import type { Grade, HealthView } from './useHealth';

export const GRADE_COLOR: Record<Grade, string> = {
  ok: '#36e4e8',
  busy: '#ffc857',
  bad: '#ff2d86',
};

function Dot({ label, grade, tip }: { label: string; grade: Grade; tip: string }) {
  return (
    <span
      title={tip}
      className="flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full bg-[#0b1638] text-[#f4e9cf] border border-white/15"
    >
      <i
        className="w-2 h-2 rounded-full shrink-0"
        style={{ background: GRADE_COLOR[grade], boxShadow: `0 0 8px ${GRADE_COLOR[grade]}` }}
      />
      {label}
    </span>
  );
}

/** WIFI / SERVER / PB traffic lights + connected phones pill for the Presenter header. Click opens Dashboard (D). */
export default function HealthChip({
  health,
  onOpen,
}: {
  health: HealthView;
  onOpen: () => void;
}) {
  const d = health.data;
  const seen = d?.phones?.seen60s ?? 0;
  const wifi = d?.phones?.wifi ?? 0;
  const mobile = d?.phones?.mobile ?? 0;

  return (
    <button
      type="button"
      data-testid="presenter-health-badge"
      onClick={onOpen}
      className="flex items-center gap-1 cursor-pointer hover:opacity-90 active:scale-95 transition"
      title={`Open Dashboard (D) · Phones: ${seen} (wifi: ${wifi}, mobile: ${mobile})`}
    >
      <Dot
        label="WIFI"
        grade={health.wifi}
        tip={`Round trip ${health.rttMs ?? '–'} ms, jitter ${health.jitterMs ?? '–'} ms, ${health.failedPings}/10 pings failed${health.connection ? `, ${health.connection}` : ''}`}
      />
      <Dot
        label="SERVER"
        grade={health.server}
        tip={d ? `Event loop lag ${d.server.eventLoopLagMs} ms, memory ${d.server.rssMb} MB, ${d.server.reqPerSec} req/s` : 'No answer'}
      />
      <Dot
        label="PB"
        grade={health.pocketbase}
        tip={d ? `Ping ${d.pocketbase.pingMs ?? '–'} ms, p95 ${d.pocketbase.p95Ms ?? '–'} ms, ${d.pocketbase.failedWrites1m} failed writes/min` : 'No answer'}
      />
      <span className="hidden xl:inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-[#0b1638] text-[#ffc857] border border-[#ffc857]/40 tabular-nums">
        📱 {seen}
        <span className="text-[11px] font-medium text-[#a99f86]">
          (W:{wifi} · M:{mobile})
        </span>
      </span>
    </button>
  );
}
