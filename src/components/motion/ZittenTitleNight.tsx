'use client';

// Variation C — "Night": deep purple stage, TEVEEL in glossy gold chrome with a
// travelling highlight, letters drop in with impact rings, bokeh in the house colours.
import React, { useMemo } from 'react';
import {
  DEFAULT_TUNE, clamp, prog, easeOutCubic, easeOutExpo, easeInOutSine, rand, Grain,
  type ZittenTitleProps,
} from './ZittenTitle';
import ThemedParticles from './ThemedParticles';

const BOKEH = ['#ff2d86', '#ffc857', '#36e4e8'];

const easeOutBounce = (x: number) => {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
};

export default function ZittenTitleNight({ title, subline, time: t, fontFamily, tune, particles = [] }: ZittenTitleProps) {
  const T = { ...DEFAULT_TUNE, ...tune };
  const font = fontFamily || '"League Gothic", Impact, sans-serif';
  const letters = useMemo(() => title.toUpperCase().split(''), [title]);
  // Fit to width like the originals: short words big, long phrases smaller (Anton ≈ 0.48em per char)
  const titleSize = Math.min(44, 158 / Math.max(1, letters.length * 0.48));
  const sublineSize = Math.min(18, 140 / Math.max(1, subline.length * 0.42));

  const stageIn = easeOutCubic(prog(t, 0, 1.4));
  const hit = Math.max(0, 1 - Math.abs(t - T.shineAt) / 0.4);
  const push = 1 + T.push * easeInOutSine(prog(t, 0, 15));

  // Subline: neon flicker on, then slides under the title
  const sOn = prog(t, T.sublineIn, 1.2);
  const flicker = sOn <= 0 ? 0 : sOn >= 1 ? 1 : [0.2, 0, 0.7, 0.1, 1, 0.4, 1][Math.floor(sOn * 7)] ?? 1;
  const sDrop = easeOutCubic(prog(t, T.sublineDrop, 0.8));
  const sublineY = -28 + sDrop * 38;

  // Chrome highlight position travels across the word
  const sheen = ((t * 0.18) % 1.4) * 100 - 20;

  return (
    <div
      className="absolute inset-0 overflow-hidden select-none"
      style={{
        fontFamily: font,
        containerType: 'size',
        background: 'radial-gradient(90% 80% at 50% 40%, #3a1170 0%, #1c0838 55%, #0b0318 100%)',
      } as React.CSSProperties}
    >
      {/* Bokeh */}
      <div className="absolute inset-0 pointer-events-none" style={{ opacity: stageIn }}>
        {Array.from({ length: 28 }, (_, i) => {
          const x = rand(i) * 100 + Math.sin(t * 0.2 + i) * 3;
          const y = rand(i + 50) * 100 + Math.cos(t * 0.17 + i) * 3;
          const s = 4 + rand(i + 9) * 14;
          const pulse = 0.35 + 0.35 * Math.sin(t * (0.6 + rand(i + 4)) + i);
          return (
            <span
              key={i}
              className="absolute rounded-full"
              style={{
                left: `${x}%`, top: `${y}%`, width: `${s}cqh`, height: `${s}cqh`,
                transform: 'translate(-50%,-50%)',
                background: `radial-gradient(circle, ${BOKEH[i % 3]}55 0%, ${BOKEH[i % 3]}22 45%, transparent 70%)`,
                opacity: pulse + hit * 0.4,
                filter: 'blur(0.4cqh)',
              }}
            />
          );
        })}
      </div>

      {/* Floor reflection glow */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 pointer-events-none" style={{ background: 'radial-gradient(60% 60% at 50% 100%, rgba(255,200,87,0.18), transparent 70%)' }} />

      <div className="absolute inset-0" style={{ transform: `scale(${push})`, transformOrigin: '50% 45%' }}>
        {/* Title: gold chrome letters dropping in */}
        <div className="absolute left-0 right-0 flex justify-center" style={{ top: '50%', transform: 'translateY(-80%)' }}>
          <div className="relative flex items-end" style={{ fontSize: `${titleSize}cqh`, lineHeight: 0.86 }}>
            {letters.map((ch, i) => {
              const start = T.typeStart + i * T.typeStep;
              if (t < start) return <span key={i} style={{ opacity: 0 }}>{ch}</span>;
              const p = prog(t, start, 0.6);
              const drop = (1 - easeOutBounce(p)) * -1.1; // em
              const ring = prog(t, start + 0.22, 0.5);
              return (
                <span key={i} className="relative inline-block" style={{ transform: `translateY(${drop}em)`, opacity: clamp(p * 5) }}>
                  {/* chrome fill */}
                  <span
                    style={{
                      backgroundImage: `linear-gradient(180deg, #fff6d6 0%, #ffd66b 28%, #c98a12 50%, #ffe08a 62%, #fff3c4 78%, #b9780a 100%)`,
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                      color: 'transparent',
                      filter: 'drop-shadow(0 0.03em 0 #7a4a00) drop-shadow(0 0.1em 0.12em rgba(0,0,0,0.6))',
                    }}
                  >
                    {ch === ' ' ? ' ' : ch}
                  </span>
                  {/* impact ring */}
                  {ring > 0 && ring < 1 && (
                    <span
                      aria-hidden
                      className="absolute left-1/2 rounded-full pointer-events-none"
                      style={{
                        bottom: '-0.04em',
                        width: `${0.2 + ring * 1.1}em`,
                        height: `${(0.2 + ring * 1.1) * 0.22}em`,
                        transform: 'translate(-50%, 50%)',
                        border: '0.012em solid rgba(255,200,87,0.9)',
                        opacity: 1 - ring,
                      }}
                    />
                  )}
                </span>
              );
            })}

            {/* travelling sheen */}
            <span
              aria-hidden
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage: `linear-gradient(110deg, transparent ${sheen - 8}%, rgba(255,255,255,0.95) ${sheen}%, transparent ${sheen + 8}%)`,
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                mixBlendMode: 'screen',
                opacity: t > T.typeStart + T.typeStep * letters.length ? 1 : 0,
              }}
            >
              {letters.join('')}
            </span>
          </div>
        </div>

        {/* Neon subline */}
        <div className="absolute left-0 right-0 flex justify-center" style={{ top: `calc(50% + ${sublineY}cqh)` }}>
          <div
            style={{
              fontSize: `${sublineSize}cqh`,
              lineHeight: 1,
              color: '#ffe9f3',
              opacity: flicker,
              textShadow: `0 0 0.04em #fff, 0 0 0.12em #ff2d86, 0 0 0.3em #ff2d86, 0 0 0.6em rgba(255,45,134,${0.5 + hit * 0.5})`,
            }}
          >
            {subline.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Question-themed lanterns + stars after the drop */}
      <ThemedParticles t={t} startAt={T.shineAt} items={particles} amount={T.glitter} mode="float" />

      {/* Light streak on the hit */}
      {t >= T.shineAt - 0.1 && t < T.shineAt + 1 && (
        <div
          className="absolute inset-y-0 pointer-events-none"
          style={{
            left: `${-30 + easeOutExpo(prog(t, T.shineAt - 0.1, 0.9)) * 160}%`,
            width: '22%',
            background: 'linear-gradient(90deg, transparent, rgba(54,228,232,0.35), rgba(255,255,255,0.55), rgba(255,45,134,0.35), transparent)',
            transform: 'skewX(-18deg)',
            mixBlendMode: 'screen',
          }}
        />
      )}
      <div className="absolute inset-0 pointer-events-none" style={{ background: '#ffc857', opacity: hit * 0.15, mixBlendMode: 'screen' }} />
      <Grain />
    </div>
  );
}
