'use client';

// Plays one motion-graphic question title on its own clock from the moment it mounts.
// The display uses it silent; the presenter uses it with the soundtrack.
import React, { useEffect, useMemo, useState } from 'react';
import ZittenTitleGameshow from './ZittenTitleGameshow';
import ZittenTitleNight from './ZittenTitleNight';
import { planMotionTitle, splitHeading, type MotionLook } from './plan';
import { resolveDisplayMedia } from '@/lib/displayMedia';

const FONT_FAMILIES: Record<string, string> = {
  Anton: '"Anton"',
  'League Gothic': '"League Gothic", "Barlow Condensed"',
  'Bebas Neue': '"Bebas Neue", "Anton"',
  Druk: '"Druk Condensed", "Druk", "Anton"',
};

const LOOKS = { B: ZittenTitleGameshow, C: ZittenTitleNight } as const;

export interface MotionTitlePlayerProps {
  heading: string;            // "Superfoods /n Ik zweer erbij"
  look: MotionLook;
  particles?: string[];
  font?: string;              // "Anton" | "League Gothic" | "Bebas Neue" | "Druk"
  soundtrackUrl?: string;     // played only when withAudio
  withAudio?: boolean;
  /** Show a still frame at this time instead of playing (e.g. the "next" preview). */
  stillAt?: number;
}

export default function MotionTitlePlayer({ heading, look, particles = [], font = 'Anton', soundtrackUrl, withAudio = false, stillAt }: MotionTitlePlayerProps) {
  const { title, subline } = useMemo(() => splitHeading(heading), [heading]);
  const plan = useMemo(() => planMotionTitle(title, look), [title, look]);
  const [time, setTime] = useState(stillAt ?? 0);
  const Comp = LOOKS[look];
  const fontFamily = `${FONT_FAMILIES[font] ?? font}, Impact, sans-serif`;

  // Clock from mount; holds the last frame at the end.
  useEffect(() => {
    if (stillAt !== undefined) {
      setTime(stillAt === Infinity ? plan.duration : stillAt);
      return;
    }
    const perf0 = performance.now();
    let raf = 0;
    const tick = () => {
      const t = (performance.now() - perf0) / 1000;
      setTime(Math.min(t, plan.duration));
      if (t < plan.duration) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [plan.duration, stillAt]);

  // Soundtrack: sting at 0, music bed right after the drop.
  useEffect(() => {
    if (!withAudio || !soundtrackUrl || stillAt !== undefined) return;
    let cancelled = false;
    const sources: AudioBufferSourceNode[] = [];
    const startedAt = performance.now();
    (async () => {
      try {
        const ctx = getAudioContext();
        if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
        const buf = await getBuffer(ctx, resolveDisplayMedia(soundtrackUrl));
        if (cancelled) return;
        // Account for loading time so sound stays on the picture.
        const from = (performance.now() - startedAt) / 1000;
        const now = ctx.currentTime + 0.02;
        for (const seg of plan.segments) {
          if (seg.at + seg.duration <= from) continue;
          const skip = Math.max(0, from - seg.at);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(now + Math.max(0, seg.at - from), seg.offset + skip, seg.duration - skip);
          sources.push(src);
        }
      } catch (err) {
        console.warn('[MotionTitle] soundtrack failed', err);
      }
    })();
    return () => {
      cancelled = true;
      sources.forEach((s) => { try { s.stop(); } catch {} });
    };
  }, [withAudio, soundtrackUrl, plan.segments, stillAt]);

  return (
    <div className="absolute inset-0" style={{ containerType: 'size' } as React.CSSProperties}>
      <Comp title={title} subline={subline} particles={particles} time={time} tune={plan.tune} fontFamily={fontFamily} />
    </div>
  );
}

// One AudioContext for the whole page (browsers limit how many may exist).
let sharedCtx: AudioContext | null = null;
function getAudioContext(): AudioContext {
  if (!sharedCtx) sharedCtx = new AudioContext();
  return sharedCtx;
}

// Decoded soundtracks are cached per AudioContext so switching questions is instant.
const bufferCache = new WeakMap<AudioContext, Map<string, Promise<AudioBuffer>>>();
function getBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  let m = bufferCache.get(ctx);
  if (!m) { m = new Map(); bufferCache.set(ctx, m); }
  let p = m.get(url);
  if (!p) {
    p = fetch(url).then((r) => r.arrayBuffer()).then((d) => ctx.decodeAudioData(d));
    m.set(url, p);
  }
  return p;
}
