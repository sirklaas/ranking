'use client';

// Local fine-tuning page for the Zitten en Staan motion graphics.
// All questions (07/05–07/15) from the Standaard show, alternating look B / C.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_TUNE, type ZittenTune, type ZittenTitleProps } from '@/components/motion/ZittenTitle';
import ZittenTitleGameshow from '@/components/motion/ZittenTitleGameshow';
import ZittenTitleNight from '@/components/motion/ZittenTitleNight';
import { getShowPack, showMediaUrl } from '../../../rankingengine/packs.ts';
import '@/components/motion/druk.css';

const FONTS: { id: string; label: string; family: string }[] = [
  { id: 'anton', label: 'Anton', family: '"Anton", Impact, sans-serif' },
  { id: 'druk', label: 'Druk', family: '"Druk Condensed", "Druk", Impact, sans-serif' },
  { id: 'league', label: 'League Gothic', family: '"League Gothic", "Barlow Condensed", Impact, sans-serif' },
  { id: 'shoulders', label: 'Big Shoulders Black', family: '"Big Shoulders", "Barlow Condensed", Impact, sans-serif' },
  { id: 'bebas', label: 'Bebas Neue', family: '"Bebas Neue", "Anton", Impact, sans-serif' },
];

const LOOKS: Record<'B' | 'C', { label: string; Comp: React.ComponentType<ZittenTitleProps>; land: number }> = {
  // land = seconds after a letter starts until it has landed (the "drop")
  B: { label: 'Gameshow', Comp: ZittenTitleGameshow, land: 0.4 },
  C: { label: 'Night', Comp: ZittenTitleNight, land: 0.3 },
};

// Soundtrack: opening sting, then the music bed (from 5.45 s in the file)
const AUDIO = '/shows/standard/media/zitten-soundtrack.m4a';
const STING = { offset: 0, duration: 1.2 };
const MUSIC = { offset: 5.45, duration: 10.17 - 5.45 };

const SHOW = 'standard';
const QUESTIONS = Object.entries(getShowPack(SHOW).headings)
  .filter(([k]) => k >= '07/05' && k <= '07/15')
  .map(([fase, h], i) => {
    const [title, subline = ''] = h.heading.split(/\s*\/n\s*/i);
    return { fase, title, subline, particles: h.particles ?? [], video: showMediaUrl(h.image, SHOW), look: (i % 2 === 0 ? 'B' : 'C') as 'B' | 'C' };
  });

const SLIDERS: { key: keyof ZittenTune | 'musicGap'; label: string; min: number; max: number; step: number }[] = [
  { key: 'musicGap', label: 'Muziek na drop (s)', min: 0, max: 1.5, step: 0.05 },
  { key: 'sublineIn', label: 'Subregel in (s)', min: 0, max: 3, step: 0.05 },
  { key: 'sublineDrop', label: 'Subregel zakt (s)', min: 0.5, max: 5, step: 0.05 },
  { key: 'typeStart', label: 'Letters start (s)', min: 1, max: 6, step: 0.05 },
  { key: 'typeStep', label: 'Tijd per letter (s)', min: 0.04, max: 0.6, step: 0.01 },
  { key: 'glitter', label: 'Confetti / emoji', min: 0, max: 1, step: 0.05 },
  { key: 'push', label: 'Camera push-in', min: 0, max: 0.12, step: 0.005 },
];

/** Plays parts of one audio file at exact timeline positions (Web Audio). */
function useSegmentPlayer(url: string) {
  const ctxRef = useRef<AudioContext | null>(null);
  const bufRef = useRef<AudioBuffer | null>(null);
  const live = useRef<AudioBufferSourceNode[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => {
        const ctx = ctxRef.current ?? new AudioContext();
        ctxRef.current = ctx;
        return ctx.decodeAudioData(data);
      })
      .then((buf) => { if (!cancelled) bufRef.current = buf; })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [url]);

  const stop = useCallback(() => {
    live.current.forEach((s) => { try { s.stop(); } catch {} });
    live.current = [];
  }, []);

  const start = useCallback(async (from: number, segments: { at: number; offset: number; duration: number }[]) => {
    stop();
    const ctx = ctxRef.current ?? new AudioContext();
    ctxRef.current = ctx;
    if (ctx.state === 'suspended') await ctx.resume();
    const buf = bufRef.current;
    if (!buf) return;
    const now = ctx.currentTime + 0.02;
    for (const seg of segments) {
      if (seg.at + seg.duration <= from) continue;
      const skip = Math.max(0, from - seg.at);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(now + Math.max(0, seg.at - from), seg.offset + skip, seg.duration - skip);
      live.current.push(src);
    }
  }, [stop]);

  return { start, stop };
}

export default function MotionPreviewPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [index, setIndex] = useState(QUESTIONS.length - 1); // start on Teveel
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [autoNext, setAutoNext] = useState(false);
  const [compare, setCompare] = useState(false);
  const [showTune, setShowTune] = useState(false);
  const [tune, setTune] = useState<ZittenTune>(DEFAULT_TUNE);
  const [musicGap, setMusicGap] = useState(0.15);
  const [lookOverride, setLookOverride] = useState<Record<number, 'B' | 'C'>>({});
  const [fontId, setFontId] = useState('anton');
  const [drukFound, setDrukFound] = useState<boolean | null>(null);
  const fontFamily = FONTS.find((f) => f.id === fontId)!.family;
  const audio = useSegmentPlayer(AUDIO);

  const q = QUESTIONS[index];
  const lookId = lookOverride[index] ?? q.look;
  const look = LOOKS[lookId];

  // The drop = the last letter has landed; the music bed and the hit effects start just after.
  // Long titles type faster so every question drops within ~2 s of the first letter.
  const letterCount = q.title.length;
  const typeStep = Math.min(tune.typeStep, 2 / Math.max(1, letterCount - 1));
  const musicAt = tune.typeStart + typeStep * (letterCount - 1) + look.land + musicGap;
  const pageTune = useMemo(() => ({ ...tune, typeStep, shineAt: musicAt }), [tune, typeStep, musicAt]);
  const duration = musicAt + MUSIC.duration + 1.5;
  const segments = useMemo(() => [
    { at: 0, ...STING },
    { at: musicAt, ...MUSIC },
  ], [musicAt]);

  useEffect(() => {
    if (fontId !== 'druk' || typeof document === 'undefined') return;
    Promise.all([document.fonts.load('40px "Druk Condensed"'), document.fonts.load('40px "Druk"')])
      .then(([a, b]) => setDrukFound(a.length + b.length > 0))
      .catch(() => setDrukFound(false));
  }, [fontId]);

  // Clock: wall time since "play".
  const clock = useRef({ t0: 0, perf0: 0 });
  const timeRef = useRef(0);
  timeRef.current = time;
  const pendingAutoPlay = useRef(false);

  const pause = useCallback(() => {
    audio.stop();
    videoRef.current?.pause();
    setPlaying(false);
  }, [audio]);

  const goTo = useCallback((i: number, thenPlay = false) => {
    pause();
    const n = (i + QUESTIONS.length) % QUESTIONS.length;
    setIndex(n);
    setTime(0);
    timeRef.current = 0;
    pendingAutoPlay.current = thenPlay;
  }, [pause]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const t = clock.current.t0 + (performance.now() - clock.current.perf0) / 1000;
      if (t >= duration) {
        setTime(duration);
        pause();
        if (autoNext) goTo(index + 1, true);
        return;
      }
      setTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration, pause, autoNext, goTo, index]);

  const seek = useCallback((s: number) => {
    const v = Math.min(duration, Math.max(0, s));
    if (videoRef.current) videoRef.current.currentTime = v;
    setTime(v);
  }, [duration]);

  const play = useCallback(async () => {
    let start = timeRef.current;
    if (start >= duration - 0.05) start = 0;
    seek(start);
    await audio.start(start, segments);
    if (videoRef.current) {
      videoRef.current.currentTime = start;
      videoRef.current.play().catch(() => {});
    }
    clock.current = { t0: start, perf0: performance.now() };
    setPlaying(true);
  }, [audio, duration, seek, segments]);

  // After moving to the next question with "Doorspelen", start it.
  useEffect(() => {
    if (pendingAutoPlay.current) {
      pendingAutoPlay.current = false;
      play();
    }
  }, [index, play]);

  const restart = useCallback(() => {
    pause();
    timeRef.current = 0;
    play();
  }, [pause, play]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); if (playing) pause(); else play(); }
      if (e.key === 'r' || e.key === 'R') restart();
      if (e.key === 'ArrowRight') { pause(); seek(time + (e.shiftKey ? 1 : 1 / 24)); }
      if (e.key === 'ArrowLeft') { pause(); seek(time - (e.shiftKey ? 1 : 1 / 24)); }
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); goTo(index + 1); }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); goTo(index - 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, play, pause, restart, seek, time, goTo, index]);

  const Comp = look.Comp;

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-[#0d0d12] text-white" style={{ fontFamily: '"Barlow Semi Condensed", sans-serif' }}>
      {/* Question strip */}
      <div className="shrink-0 flex items-center gap-1.5 px-3 pt-3 overflow-hidden">
        {QUESTIONS.map((x, i) => {
          const l = lookOverride[i] ?? x.look;
          return (
            <button
              key={x.fase}
              onClick={() => goTo(i)}
              className={`flex-1 min-w-0 rounded-lg px-2 py-1.5 text-left border ${i === index ? 'border-[#ffc857] bg-white/10' : 'border-white/10 hover:bg-white/5'}`}
            >
              <div className="flex items-center gap-1 text-[10px] text-white/50">
                <span>{i + 1}</span>
                <span className={`px-1 rounded ${l === 'B' ? 'bg-[#ffc857] text-black' : 'bg-[#7630D6] text-white'}`}>{l}</span>
              </div>
              <div className="text-xs font-bold truncate uppercase">{x.title}</div>
            </button>
          );
        })}
      </div>

      {/* Stage(s) */}
      <div className={`flex-1 min-h-0 grid gap-3 p-3 ${compare ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <Stage label={compare ? `${lookId} · ${look.label}` : undefined}>
          <Comp title={q.title} subline={q.subline} particles={q.particles} time={time} tune={pageTune} fontFamily={fontFamily} />
        </Stage>
        {compare && (
          <Stage label="Origineel (video)">
            <video key={q.video} ref={videoRef} src={q.video} muted playsInline className="absolute inset-0 w-full h-full object-cover" />
          </Stage>
        )}
      </div>

      {/* Controls */}
      <div className="shrink-0 border-t border-white/10 bg-black/40 px-4 py-3 flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <button onClick={() => goTo(index - 1)} className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20" aria-label="Vorige vraag">◀</button>
          <button onClick={playing ? pause : play} className="w-24 py-2 rounded-lg bg-[#ff2d86] font-bold">
            {playing ? 'Pauze' : 'Afspelen'}
          </button>
          <button onClick={() => goTo(index + 1)} className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20" aria-label="Volgende vraag">▶</button>
          <button onClick={restart} className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20">Opnieuw</button>
          <div className="relative flex-1">
            <input
              type="range" min={0} max={duration} step={1 / 24} value={Math.min(time, duration)}
              onChange={(e) => { pause(); seek(parseFloat(e.target.value)); }}
              className="w-full accent-[#ffc857]"
              aria-label="Tijdlijn"
            />
            <Marker at={musicAt} of={duration} color="#36e4e8" label="drop · muziek" />
          </div>
          <span className="font-mono text-sm w-24 text-right tabular-nums">{time.toFixed(2)} / {duration.toFixed(1)}s</span>
          <div className="flex rounded-lg overflow-hidden border border-white/15 text-sm" title="Look voor deze vraag">
            {(['B', 'C'] as const).map((l) => (
              <button
                key={l}
                onClick={() => { pause(); setLookOverride((p) => ({ ...p, [index]: l })); }}
                className={`px-3 py-2 ${lookId === l ? 'bg-[#ffc857] text-black font-bold' : 'bg-white/5 hover:bg-white/15'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <select value={fontId} onChange={(e) => setFontId(e.target.value)} className="bg-white/10 rounded-lg px-2 py-2 text-sm" aria-label="Lettertype">
            {FONTS.map((f) => <option key={f.id} value={f.id} className="bg-[#0d0d12]">{f.label}</option>)}
          </select>
          {fontId === 'druk' && drukFound === false && (
            <span className="text-xs text-[#ffc857] max-w-40 leading-tight">Druk niet gevonden: zet de bestanden in public/fonts/druk/</span>
          )}
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} className="accent-[#ff2d86]" />
            Doorspelen
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={compare} onChange={(e) => { setCompare(e.target.checked); pause(); }} className="accent-[#36e4e8]" />
            Origineel
          </label>
          <button onClick={() => setShowTune((v) => !v)} className={`px-3 py-2 rounded-lg text-sm ${showTune ? 'bg-[#36e4e8] text-black' : 'bg-white/10 hover:bg-white/20'}`}>
            Afstellen
          </button>
        </div>

        {showTune && (
          <div className="grid grid-cols-8 gap-x-4 gap-y-2 text-xs">
            {SLIDERS.map((s) => (
              <Slider
                key={s.key} label={s.label} min={s.min} max={s.max} step={s.step}
                value={s.key === 'musicGap' ? musicGap : tune[s.key]}
                onChange={(v) => { pause(); if (s.key === 'musicGap') setMusicGap(v); else setTune((p) => ({ ...p, [s.key]: v })); }}
              />
            ))}
            <button onClick={() => { setTune(DEFAULT_TUNE); setMusicGap(0.15); }} className="self-end px-3 py-1.5 rounded bg-white/10 hover:bg-white/20">Standaard</button>
          </div>
        )}
        <div className="text-[11px] text-white/40">Spatie = afspelen/pauze · R = opnieuw · ↑/↓ = vorige/volgende vraag · ←/→ = 1 frame · Shift+←/→ = 1 seconde</div>
      </div>
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between"><span>{label}</span><span className="font-mono">{value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="accent-[#ffc857]" />
    </label>
  );
}

function Marker({ at, of, color, label }: { at: number; of: number; color: string; label: string }) {
  return (
    <div className="absolute -top-3 pointer-events-none flex flex-col items-center" style={{ left: `${(at / of) * 100}%`, transform: 'translateX(-50%)' }}>
      <span className="text-[9px] leading-none whitespace-nowrap" style={{ color }}>{label}</span>
      <span className="w-0.5 h-4" style={{ background: color }} />
    </div>
  );
}

function Stage({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <div className="relative min-h-0 min-w-0 flex flex-col">
      {label && <div className="text-xs text-white/60 mb-1 text-center">{label}</div>}
      <div className="relative flex-1 min-h-0 flex items-center justify-center" style={{ containerType: 'size' } as React.CSSProperties}>
        <div className="relative rounded-xl overflow-hidden shadow-2xl" style={{ width: 'min(100cqw, 100cqh * 16 / 9)', aspectRatio: '16 / 9' }}>
          {children}
        </div>
      </div>
    </div>
  );
}
