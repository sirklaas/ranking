'use client';

// Variation B — "Gameshow": rotating sunburst, 3D flip-up letters,
// subline on a wiping purple ribbon, zoom punch on the music hit.
import React, { useMemo } from 'react';
import {
  DEFAULT_TUNE, DEFAULT_LOOK, clamp, prog, easeOutCubic, easeOutExpo, easeOutBack, easeInOutSine, rand, Grain,
  type ZittenTitleProps,
} from './ZittenTitle';
import ThemedParticles from './ThemedParticles';

export default function ZittenTitleGameshow({ title, subline, time: t, look, fontFamily, tune, particles = [] }: ZittenTitleProps) {
  const L = { ...DEFAULT_LOOK, ...look };
  const T = { ...DEFAULT_TUNE, ...tune };
  const font = fontFamily || '"League Gothic", Impact, sans-serif';
  const letters = useMemo(() => title.toUpperCase().split(''), [title]);
  // Fit to width like the originals: short words big, long phrases smaller (Anton ≈ 0.48em per char)
  const titleSize = Math.min(44, 158 / Math.max(1, letters.length * 0.48));
  const sublineSize = Math.min(18, 140 / Math.max(1, subline.length * 0.42));

  // Sunburst spins slowly, speeds up after the hit
  const afterHit = Math.max(0, t - T.shineAt);
  const spin = t * 6 + afterHit * afterHit * 0.9;
  const raysIn = easeOutCubic(prog(t, 0, 1.2));

  // Zoom punch on the hit, then a gentle drift
  const punchP = prog(t, T.shineAt, 0.6);
  const punch = t < T.shineAt ? 1 : 1 + 0.07 * Math.sin(punchP * Math.PI) * (1 - punchP) * 2.2;
  const drift = 1 + T.push * easeInOutSine(prog(t, T.shineAt, 10));

  // Ribbon: wipes in from the left, text slides along
  const ribbon = easeOutExpo(prog(t, T.sublineIn + 0.3, 1.1));
  const ribbonDrop = easeOutBack(prog(t, T.sublineDrop, 0.7), 1.5);
  const ribbonY = -26 + ribbonDrop * 36; // cqh from centre
  const sublineText = easeOutCubic(prog(t, T.sublineIn + 0.7, 0.9));

  const hit = Math.max(0, 1 - Math.abs(t - T.shineAt) / 0.3);

  return (
    <div className="absolute inset-0 overflow-hidden select-none" style={{ background: L.background, fontFamily: font, containerType: 'size' } as React.CSSProperties}>
      {/* Sunburst */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: '50%', top: '46%', width: '260cqw', height: '260cqw',
          transform: `translate(-50%,-50%) rotate(${spin}deg) scale(${0.6 + 0.4 * raysIn})`,
          backgroundImage: `repeating-conic-gradient(from 0deg, rgba(255,255,255,0.20) 0deg 7deg, rgba(255,255,255,0) 7deg 15deg)`,
          opacity: 0.9 * raysIn,
          maskImage: 'radial-gradient(circle, #000 0%, #000 20%, transparent 62%)',
          WebkitMaskImage: 'radial-gradient(circle, #000 0%, #000 20%, transparent 62%)',
        }}
      />
      {/* Centre glow + vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(40% 45% at 50% 44%, rgba(255,255,255,${0.45 + hit * 0.4}) 0%, rgba(255,255,255,0) 70%),
                            radial-gradient(120% 95% at 50% 50%, rgba(0,0,0,0) 50%, rgba(140,50,0,0.32) 100%)`,
        }}
      />

      <div className="absolute inset-0" style={{ transform: `scale(${punch * drift})`, transformOrigin: '50% 46%' }}>
        {/* Title: letters flip up in 3D */}
        <div className="absolute left-0 right-0 flex justify-center" style={{ top: '50%', transform: 'translateY(-80%)', perspective: '60cqh' }}>
          <div className="flex items-end" style={{ fontSize: `${titleSize}cqh`, lineHeight: 0.86, transformStyle: 'preserve-3d' }}>
            {letters.map((ch, i) => {
              const start = T.typeStart + i * T.typeStep;
              if (t < start) return <span key={i} style={{ opacity: 0 }}>{ch}</span>;
              const p = prog(t, start, 0.55);
              const flip = (1 - easeOutBack(p, 1.6)) * 95; // deg
              // a little bounce of each letter on the music hit
              const bounce = t > T.shineAt ? Math.max(0, Math.sin((t - T.shineAt - i * 0.05) * 9)) * Math.exp(-(t - T.shineAt) * 3) * 0.08 : 0;
              return (
                <span
                  key={i}
                  className="inline-block"
                  style={{
                    color: L.title,
                    transform: `translateY(${-bounce}em) rotateX(${flip}deg)`,
                    transformOrigin: '50% 100%',
                    opacity: clamp(p * 4),
                    textShadow: `0 0.02em 0 #f3b10f, 0 0.04em 0 #e8a20b, 0 0.06em 0 #d98f06, 0 0.08em 0 #c97f04, 0 0.12em 0.1em rgba(110,40,0,0.45)`,
                  }}
                >
                  {ch === ' ' ? ' ' : ch}
                </span>
              );
            })}
          </div>
        </div>

        {/* Purple ribbon with the subline */}
        <div className="absolute left-0 right-0 flex justify-center" style={{ top: `calc(50% + ${ribbonY}cqh)` }}>
          <div className="relative" style={{ fontSize: `${sublineSize}cqh`, lineHeight: 1 }}>
            <div
              className="absolute"
              style={{
                inset: '-0.12em -0.45em',
                background: L.subline,
                clipPath: `polygon(0 0, ${ribbon * 100}% 0, ${ribbon * 100 - 2}% 100%, 0 100%)`,
                transform: 'skewX(-8deg)',
                boxShadow: '0 0.08em 0.2em rgba(60,10,110,0.45)',
                borderRadius: '0.06em',
              }}
            />
            <div
              className="relative"
              style={{
                color: L.background,
                opacity: sublineText,
                transform: `translateX(${(1 - sublineText) * -0.6}em)`,
                letterSpacing: `${(1 - sublineText) * 0.2}em`,
              }}
            >
              {subline.toUpperCase()}
            </div>
          </div>
        </div>
      </div>

      {/* Question-themed burst on the drop (falls back to plain confetti) */}
      {t >= T.shineAt && (particles.length > 0
        ? <ThemedParticles t={t} startAt={T.shineAt} items={particles} amount={T.glitter} mode="burst" confettiColors={[L.subline, '#ffffff', '#ff2d86', '#36e4e8']} />
        : <Confetti since={t - T.shineAt} amount={T.glitter} colors={[L.subline, '#ffffff', '#ff2d86', '#36e4e8']} />)}

      <div className="absolute inset-0 pointer-events-none" style={{ background: '#fff', opacity: hit * 0.35 }} />
      <Grain />
    </div>
  );
}

function Confetti({ since, amount, colors }: { since: number; amount: number; colors: string[] }) {
  const count = Math.round(90 * amount);
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {Array.from({ length: count }, (_, i) => {
        const angle = rand(i) * Math.PI * 2;
        const speed = 45 + rand(i + 1) * 70; // cqw/s
        const x = 50 + Math.cos(angle) * speed * Math.min(since, 0.6) * (1 - Math.min(since, 0.6) / 1.4);
        const y = 46 + Math.sin(angle) * speed * 0.55 * Math.min(since, 0.6) + since * since * 9; // gravity
        const rot = since * (300 + rand(i + 2) * 400);
        const w = 0.8 + rand(i + 3) * 1.2;
        const fade = clamp(1 - (since - 2.5) / 1.5);
        return (
          <span
            key={i}
            className="absolute"
            style={{
              left: `${x}%`, top: `${y}%`, width: `${w}cqh`, height: `${w * 0.45}cqh`,
              background: colors[i % colors.length],
              transform: `translate(-50%,-50%) rotate(${rot}deg) scaleY(${Math.cos(rot / 40)})`,
              opacity: fade,
              borderRadius: '0.1cqh',
            }}
          />
        );
      })}
    </div>
  );
}
