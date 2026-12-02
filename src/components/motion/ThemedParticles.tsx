'use client';

// Question-themed particles (emoji from show.json "particles"), deterministic in time.
import React from 'react';
import { clamp, rand, easeOutExpo } from './ZittenTitle';

interface Props {
  t: number;          // timeline seconds
  startAt: number;    // the drop / music hit
  items: string[];    // emoji
  amount: number;     // 0..1
  mode: 'burst' | 'float';
  confettiColors?: string[];
}

export default function ThemedParticles({ t, startAt, items, amount, mode, confettiColors = [] }: Props) {
  if (t < startAt || amount <= 0) return null;
  const since = t - startAt;
  return mode === 'burst'
    ? <Burst since={since} t={t} items={items} amount={amount} colors={confettiColors} />
    : <Float since={since} t={t} items={items} amount={amount} />;
}

/** Explodes from the title on the drop, falls with gravity, then keeps a light rain going. */
function Burst({ since, t, items, amount, colors }: { since: number; t: number; items: string[]; amount: number; colors: string[] }) {
  const burstCount = Math.round(70 * amount);
  const rainCount = Math.round(16 * amount);
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {Array.from({ length: burstCount }, (_, i) => {
        const isEmoji = items.length > 0 && (colors.length === 0 || i % 3 !== 2);
        const angle = -Math.PI / 2 + (rand(i) - 0.5) * Math.PI * 1.7; // mostly upward fan
        const speed = 55 + rand(i + 1) * 75;
        const k = Math.min(since, 1.6);
        const x = 50 + Math.cos(angle) * speed * k * 0.55;
        const y = 42 + Math.sin(angle) * speed * k * 0.75 + since * since * 26; // gravity
        if (y > 115) return null;
        const rot = (rand(i + 2) - 0.5) * 2 * since * 260;
        const pop = easeOutExpo(clamp(since / 0.25));
        const size = isEmoji ? 4.5 + rand(i + 3) * 4 : 1 + rand(i + 3) * 1.2;
        return (
          <span
            key={i}
            className="absolute leading-none"
            style={{
              left: `${x}%`, top: `${y}%`,
              transform: `translate(-50%,-50%) rotate(${rot}deg) scale(${pop})`,
              fontSize: `${size}cqh`,
              width: isEmoji ? undefined : `${size}cqh`,
              height: isEmoji ? undefined : `${size * 0.45}cqh`,
              background: isEmoji ? undefined : colors[i % colors.length],
              filter: isEmoji ? 'drop-shadow(0 0.4cqh 0.6cqh rgba(0,0,0,0.25))' : undefined,
            }}
          >
            {isEmoji ? items[i % items.length] : null}
          </span>
        );
      })}
      {/* gentle rain after the burst */}
      {items.length > 0 && Array.from({ length: rainCount }, (_, i) => {
        const period = 4 + rand(i + 40) * 3;
        const life = ((since - 1 + rand(i + 41) * period) % period) / period; // 0..1
        if (since < 1 + rand(i + 42) * 1.5) return null;
        const x = rand(i + 43) * 100 + Math.sin(t * 1.2 + i) * 2;
        const y = -8 + life * 120;
        return (
          <span
            key={`r${i}`}
            className="absolute leading-none"
            style={{
              left: `${x}%`, top: `${y}%`,
              fontSize: `${3 + rand(i + 44) * 3}cqh`,
              transform: `translate(-50%,-50%) rotate(${Math.sin(t * 2 + i) * 25}deg)`,
              opacity: 0.85,
              filter: 'drop-shadow(0 0.4cqh 0.6cqh rgba(0,0,0,0.2))',
            }}
          >
            {items[(i + 3) % items.length]}
          </span>
        );
      })}
    </div>
  );
}

/** Rises slowly from below with a soft glow and twinkling stars, like lanterns. */
function Float({ since, t, items, amount }: { since: number; t: number; items: string[]; amount: number }) {
  const count = Math.round(22 * amount);
  const fadeIn = clamp(since / 0.6);
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ opacity: fadeIn }}>
      {items.length > 0 && Array.from({ length: count }, (_, i) => {
        const period = 5 + rand(i + 60) * 4;
        const life = ((since + rand(i + 61) * period) % period) / period;
        const x = rand(i + 62) * 100 + Math.sin(t * 0.8 + i * 1.7) * 3;
        const y = 112 - life * 125;
        const size = 3.5 + rand(i + 63) * 4.5;
        const fade = Math.sin(life * Math.PI);
        return (
          <span
            key={i}
            className="absolute leading-none"
            style={{
              left: `${x}%`, top: `${y}%`,
              fontSize: `${size}cqh`,
              transform: `translate(-50%,-50%) rotate(${Math.sin(t + i) * 15}deg)`,
              opacity: 0.25 + fade * 0.75,
              filter: `drop-shadow(0 0 1.2cqh rgba(255,200,87,0.55)) drop-shadow(0 0 2.5cqh rgba(255,45,134,0.35))`,
            }}
          >
            {items[i % items.length]}
          </span>
        );
      })}
      {/* twinkling stars */}
      {Array.from({ length: Math.round(30 * amount) }, (_, i) => {
        const tw = Math.max(0, Math.sin(t * (2 + rand(i + 80) * 3) + i * 2.1));
        const s = 0.8 + rand(i + 81) * 1.6;
        return (
          <span
            key={`s${i}`}
            className="absolute"
            style={{
              left: `${rand(i + 82) * 100}%`, top: `${rand(i + 83) * 100}%`,
              width: `${s}cqh`, height: `${s}cqh`,
              transform: `translate(-50%,-50%) rotate(45deg) scale(${tw})`,
              background: 'radial-gradient(circle, #fff 0%, rgba(255,255,255,0.8) 20%, transparent 60%)',
              clipPath: 'polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%)',
              opacity: tw,
            }}
          />
        );
      })}
    </div>
  );
}
