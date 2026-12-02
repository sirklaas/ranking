'use client';

// Motion-graphic replacement for the "Zitten en Staan" question videos.
// Everything is computed from a single clock (seconds), so it can be played,
// scrubbed and synced to the soundtrack frame-exactly.
import React, { useEffect, useMemo, useRef } from 'react';

export interface ZittenTitleLook {
  background: string; // e.g. '#FCBD16'
  subline: string;    // colour of the small line, e.g. '#7630D6'
  title: string;      // colour of the big word, e.g. '#FFFFFF'
}

export interface ZittenTitleProps {
  title: string;        // big word, e.g. 'TEVEEL'
  subline: string;      // small line, e.g. 'IK DRINK NOOIT'
  time: number;         // seconds since start
  look?: Partial<ZittenTitleLook>;
  fontFamily?: string;
  /** Themed particles for this question (emoji). */
  particles?: string[];
  /** Fine-tuning knobs (all optional). */
  tune?: Partial<ZittenTune>;
}

export interface ZittenTune {
  sublineIn: number;    // s: blur-in starts
  sublineDrop: number;  // s: subline drops to its place
  cursorIn: number;     // s: cursor appears
  typeStart: number;    // s: first letter
  typeStep: number;     // s between letters
  shineAt: number;      // s: first shine sweep (music hit)
  shineEvery: number;   // s between shine sweeps
  glitter: number;      // 0..1 amount of sparkles
  push: number;         // slow camera push-in amount (0..0.1)
}

export const DEFAULT_TUNE: ZittenTune = {
  sublineIn: 0.25,
  sublineDrop: 2.3,
  cursorIn: 3.0,
  typeStart: 3.6,
  typeStep: 0.28,
  shineAt: 5.5,
  shineEvery: 3.2,
  glitter: 0.6,
  push: 0.045,
};

export const DEFAULT_LOOK: ZittenTitleLook = {
  background: '#FCBD16',
  subline: '#7630D6',
  title: '#FFFFFF',
};

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const prog = (t: number, start: number, dur: number) => clamp((t - start) / dur);
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
export const easeOutBack = (x: number, s = 1.9) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
export const easeInOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;

// Deterministic pseudo-random (same sparkles every play/scrub)
export const rand = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export default function ZittenTitle({ title, subline, time: t, look, fontFamily, tune }: ZittenTitleProps) {
  const L = { ...DEFAULT_LOOK, ...look };
  const T = { ...DEFAULT_TUNE, ...tune };
  const font = fontFamily || '"League Gothic", "Bebas Neue", "Oswald", Impact, sans-serif';
  const letters = useMemo(() => title.toUpperCase().split(''), [title]);

  // ── Subline: blur-in at the top, then drop to sit under the title ──
  const sIn = easeOutCubic(prog(t, T.sublineIn, 1.6));
  const sDrop = easeOutBack(prog(t, T.sublineDrop, 0.75), 1.4);
  const sublineBlur = (1 - sIn) * 28;
  const sublineSpacing = (1 - sIn) * 0.35; // em
  const sublineY = -30 + sDrop * 40; // cqh, relative to centre
  const sublineOpacity = sIn;

  // ── Typing ──
  const typed = t < T.typeStart ? 0 : Math.min(letters.length, Math.floor((t - T.typeStart) / T.typeStep) + 1);
  const typingDone = T.typeStart + T.typeStep * letters.length;
  const cursorVisible = t >= T.cursorIn && t < typingDone + 0.9 && Math.floor(t * 2.4) % 2 === 0;

  // ── Music hit: camera push, shine sweeps, glitter ──
  const push = 1 + T.push * easeInOutSine(prog(t, T.shineAt - 0.4, 10));
  const hit = Math.max(0, 1 - Math.abs(t - T.shineAt) / 0.35); // flash pulse around the hit
  const shineCycle = t < T.shineAt ? -1 : ((t - T.shineAt) % T.shineEvery) / 1.1; // 0..1 during a sweep
  const shinePos = shineCycle >= 0 && shineCycle <= 1 ? -30 + easeInOutSine(shineCycle) * 160 : -60; // %

  // Light that follows the typing, then breathes
  const glowX = 50 + Math.sin(t * 0.35) * 18;
  const glowY = 42 + Math.cos(t * 0.27) * 10;

  return (
    <div
      className="absolute inset-0 overflow-hidden select-none"
      style={{ background: L.background, fontFamily: font, containerType: 'size' } as React.CSSProperties}
    >
      {/* Soft moving light + vignette for depth */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(60% 55% at ${glowX}% ${glowY}%, rgba(255,255,255,${0.32 + hit * 0.25}) 0%, rgba(255,255,255,0) 60%),
                       radial-gradient(120% 90% at 50% 50%, rgba(0,0,0,0) 55%, rgba(120,40,0,0.22) 100%)`,
        }}
      />

      {/* Diagonal light rays drifting slowly */}
      <div
        className="absolute -inset-1/4 pointer-events-none mix-blend-soft-light"
        style={{
          background: `repeating-linear-gradient(115deg, rgba(255,255,255,0.0) 0px, rgba(255,255,255,0.0) 70px, rgba(255,255,255,0.22) 110px, rgba(255,255,255,0.0) 160px)`,
          transform: `translateX(${(t * 14) % 160}px)`,
          opacity: 0.55,
        }}
      />

      {/* Stage with slow push-in */}
      <div className="absolute inset-0" style={{ transform: `scale(${push})`, transformOrigin: '50% 48%' }}>
        {/* Big title */}
        <div className="absolute left-0 right-0 flex justify-center" style={{ top: '50%', transform: 'translateY(-78%)' }}>
          <div className="relative flex items-end" style={{ fontSize: '42cqh', lineHeight: 0.86, letterSpacing: '0.01em' }}>
            {letters.map((ch, i) => {
              const start = T.typeStart + i * T.typeStep;
              const p = prog(t, start, 0.42);
              if (t < start) return null;
              const pop = easeOutBack(p, 2.4);
              const y = (1 - easeOutExpo(p)) * 0.35; // em
              return (
                <span
                  key={i}
                  className="relative inline-block"
                  style={{
                    color: L.title,
                    transform: `translateY(${y}em) scale(${0.55 + 0.45 * pop})`,
                    transformOrigin: '50% 90%',
                    opacity: clamp(p * 3),
                    // Layered shadow = subtle extrusion + soft drop
                    textShadow: `0 0.012em 0 rgba(255,255,255,0.9), 0 0.03em 0 #f0a80c, 0 0.05em 0 #e09a08, 0 0.07em 0.02em rgba(150,70,0,0.35), 0 0.16em 0.22em rgba(120,50,0,0.28)`,
                  }}
                >
                  {ch === ' ' ? ' ' : ch}
                </span>
              );
            })}

            {/* Shine sweep over the white letters */}
            {typed === letters.length && (
              <span
                aria-hidden
                className="absolute inset-0 pointer-events-none"
                style={{
                  backgroundImage: `linear-gradient(105deg, transparent ${shinePos - 12}%, rgba(255,255,255,0) ${shinePos - 6}%, rgba(255,246,200,0.95) ${shinePos}%, rgba(255,255,255,0) ${shinePos + 6}%, transparent ${shinePos + 12}%)`,
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  color: 'transparent',
                  mixBlendMode: 'overlay',
                }}
              >
                {letters.join('')}
              </span>
            )}

            {/* Cursor */}
            <span
              aria-hidden
              className="inline-block"
              style={{
                width: '0.035em',
                height: '0.86em',
                marginLeft: '0.04em',
                background: L.title,
                opacity: cursorVisible ? 0.95 : 0,
                boxShadow: '0 0 0.08em rgba(255,255,255,0.8)',
              }}
            />
          </div>
        </div>

        {/* Subline */}
        <div
          className="absolute left-0 right-0 flex justify-center"
          style={{ top: `calc(50% + ${sublineY}cqh)`, opacity: sublineOpacity }}
        >
          <div
            style={{
              color: L.subline,
              fontSize: '19cqh',
              lineHeight: 1,
              letterSpacing: `${sublineSpacing}em`,
              filter: `blur(${sublineBlur}px)`,
              textShadow: '0 0.04em 0 rgba(255,255,255,0.35), 0 0.08em 0.12em rgba(90,20,140,0.25)',
            }}
          >
            {subline.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Glitter */}
      <Glitter t={t} startAt={T.shineAt} amount={T.glitter} />

      {/* Flash on the music hit */}
      <div className="absolute inset-0 pointer-events-none" style={{ background: '#fff', opacity: hit * 0.28 }} />

      {/* Film grain for a premium finish */}
      <Grain />
    </div>
  );
}

function Glitter({ t, startAt, amount }: { t: number; startAt: number; amount: number }) {
  const count = Math.round(110 * amount);
  if (t < startAt - 0.1 || count === 0) return null;
  const since = t - startAt;
  return (
    <div className="absolute inset-0 pointer-events-none">
      {Array.from({ length: count }, (_, i) => {
        const bx = rand(i) * 100;
        const by = 18 + rand(i + 99) * 60;
        const speed = 0.6 + rand(i + 7) * 1.4;
        const phase = rand(i + 3) * 6.28;
        const life = (since * speed + rand(i + 11) * 4) % 4; // 0..4 s loop per sparkle
        const tw = Math.max(0, Math.sin((life / 4) * Math.PI)) * (0.5 + 0.5 * Math.sin(t * 9 + phase));
        const burst = since < 1.2 ? easeOutExpo(since / 1.2) : 1;
        const size = 0.9 + rand(i + 5) * 2.2; // cqh
        const x = bx + Math.sin(t * 0.6 + phase) * 1.5;
        const y = by - life * 2.2;
        return (
          <span
            key={i}
            className="absolute"
            style={{
              left: `${x}%`,
              top: `${y}%`,
              width: `${size}cqh`,
              height: `${size}cqh`,
              opacity: tw * burst,
              transform: `translate(-50%,-50%) rotate(${45 + t * 40 * (i % 2 ? 1 : -1)}deg)`,
              background: 'radial-gradient(circle, #fff 0%, rgba(255,255,255,0.9) 18%, rgba(255,255,255,0) 60%)',
              clipPath: 'polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%)',
            }}
          />
        );
      })}
    </div>
  );
}

export function Grain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    c.width = 256;
    c.height = 256;
    const img = ctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 18;
    }
    ctx.putImageData(img, 0, 0);
  }, []);
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="absolute inset-0 w-full h-full pointer-events-none mix-blend-overlay"
      style={{ imageRendering: 'pixelated', opacity: 0.6 }}
    />
  );
}
