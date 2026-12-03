'use client';

// Every phone stage side by side, pinned locally with /player?previewFase=…
// Read-only: the phones neither poll nor write the live session.
import { useEffect, useRef, useState } from 'react';
import { PHONE_BGS } from '@/components/phone/phoneTheme';

type Stage = { fase: string; label: string; joined: boolean; welcome?: boolean; bg?: string };

const GROUPS: { id: string; label: string; stages: Stage[] }[] = [
  {
    id: 'intro',
    label: 'Intro',
    stages: [
      { fase: '01/01', label: 'Welkom', joined: false, welcome: true },
      { fase: '01/01', label: 'QR & teams', joined: false },
      { fase: '01/02', label: 'Aanmelden', joined: false },
      { fase: '01/03', label: 'Aanmelden 2', joined: false },
      { fase: '01/04', label: 'Teamnaam', joined: true },
      { fase: '01/05', label: 'Teamyell', joined: true },
      { fase: '01/06', label: 'Selfie video', joined: true },
      { fase: '01/07', label: 'Teamleider', joined: true },
    ],
  },
  {
    id: 'bg',
    label: 'Achtergrond',
    stages: (['A', 'B', 'C', 'D'] as const).flatMap((k) => [
      { fase: '01/01', label: `${k} · ${PHONE_BGS[k].name}`, joined: false, bg: k },
      { fase: '10/05', label: `${k} · Top 3`, joined: true, bg: k },
    ]),
  },
  {
    id: 'rounds',
    label: 'Rondes',
    stages: [
      { fase: '07/05', label: 'Zitten en staan', joined: true },
      { fase: '10/05', label: 'Top 3', joined: true },
      { fase: '13/02', label: 'Krakende · goed', joined: true },
      { fase: '13/03', label: 'Krakende · minder', joined: true },
      { fase: '13/04', label: 'Krakende · result', joined: true },
      { fase: '17/05', label: 'Top 10', joined: true },
      { fase: '20/01', label: 'De Finale', joined: true },
    ],
  },
];

function Phone({ stage, scale, run }: { stage: Stage; scale: number; run: number }) {
  const slot = `pv${stage.fase.replace('/', '')}${stage.welcome ? 'w' : ''}${stage.bg || ''}`;
  const qs = new URLSearchParams({ previewFase: stage.fase, previewShow: 'standard', slot });
  if (!stage.welcome) qs.set('previewAck', '1');
  if (stage.bg) qs.set('previewBg', stage.bg);
  if (stage.joined) {
    qs.set('testName', 'Preview Speler');
    qs.set('testTeam', '1');
  }
  return (
    <div className="flex flex-col items-center gap-2 shrink-0" style={{ width: 375 * scale }}>
      <div className="w-full flex items-baseline justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ffc857]">{stage.label}</span>
        <span className="text-[11px] font-mono text-[#a99f86]">{stage.fase}</span>
      </div>
      {/* Phone body: black bezel, rounded screen, notch */}
      <div
        className="relative bg-black shadow-[0_18px_40px_rgba(0,0,0,0.55)]"
        style={{ width: 375 * scale, height: 812 * scale, borderRadius: 54 * scale, padding: 12 * scale, boxShadow: '0 0 0 2px #2a2f3d inset' }}
      >
        <div className="relative overflow-hidden w-full h-full bg-black" style={{ borderRadius: 44 * scale }}>
          <iframe
            key={`${slot}-${run}`}
            src={`/player?${qs}`}
            title={stage.label}
            style={{ width: 351, height: 788, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          />
          <div
            className="absolute left-1/2 -translate-x-1/2 bg-black pointer-events-none"
            style={{ top: 8 * scale, width: 110 * scale, height: 30 * scale, borderRadius: 20 * scale }}
          />
        </div>
      </div>
    </div>
  );
}

export default function PhoneStages() {
  const [group, setGroup] = useState(GROUPS[0].id);
  const [run, setRun] = useState(0);
  const [scale, setScale] = useState(0.5);
  const areaRef = useRef<HTMLDivElement>(null);
  const [only, setOnly] = useState<string | null>(null);
  useEffect(() => {
    setOnly(new URLSearchParams(window.location.search).get('only'));
  }, []);
  const allStages = GROUPS.find((g) => g.id === group)!.stages;
  const stages = only ? GROUPS[0].stages.concat(GROUPS[2].stages).filter((st) => st.label.toLowerCase() === only.toLowerCase() || st.fase === only).slice(0, 1) : allStages;

  // Fit all phones of the group in the viewport (no scrolling)
  useEffect(() => {
    const fit = () => {
      const el = areaRef.current;
      if (!el) return;
      const gap = 16;
      const byWidth = (el.clientWidth - gap * (stages.length - 1)) / (375 * stages.length);
      const byHeight = (el.clientHeight - 64) / 812;
      if (stages.length === 1) { setScale(Math.max(0.3, Math.min(byHeight, 1))); return; }
      setScale(Math.max(0.2, Math.min(byWidth, byHeight)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (areaRef.current) ro.observe(areaRef.current);
    return () => ro.disconnect();
  }, [stages.length]);

  return (
    <div className="fixed inset-0 bg-[#070f29] text-[#fbf4dc] flex flex-col" style={{ fontFamily: '"Barlow Semi Condensed", sans-serif' }}>
      <header className="h-14 shrink-0 px-[18px] flex items-center gap-3 bg-gradient-to-b from-[#0f1d4a] to-[#0a1638] border-b border-[#ffffff14]">
        <span className="font-light tracking-[0.08em] text-[#ffc857] text-lg uppercase" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
          Telefoon · alle stappen
        </span>
        <div className="flex gap-1.5 ml-3">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              onClick={() => setGroup(g.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold uppercase tracking-wide border transition-colors ${
                g.id === group
                  ? 'bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-[#ff2d86] text-white'
                  : 'bg-[#16296a] border-[#ffffff22] text-[#e9dfc2] hover:border-[#ffc857]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setRun((n) => n + 1)}
          className="ml-auto text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#16296a] border border-[#ffffff22] hover:border-[#ffc857]"
        >
          Herlaad
        </button>
        <span className="text-[11px] text-[#a99f86]">Alleen lokaal · schrijft niets naar de live sessie</span>
      </header>
      <div ref={areaRef} className="flex-1 min-h-0 p-[18px] flex gap-4 justify-center items-start overflow-hidden">
        {stages.map((s) => (
          <Phone key={`${s.label}-${s.fase}`} stage={s} scale={scale} run={run} />
        ))}
      </div>
    </div>
  );
}
