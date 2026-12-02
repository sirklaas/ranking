'use client';

import { useActiveShowPack } from '../../activeShow.ts';
import { showMediaUrl } from '../../packs.ts';
import { resolveDisplayMedia, useDisplayMediaOrigin } from '@/lib/displayMedia';

// Deterministic floating bokeh / sparkle orbs so SSR & client match identically
const STAGE_ORBS = Array.from({ length: 22 }, (_, i) => {
  const left = ((i * 37 + 11) % 96) + 2;
  const size = 8 + ((i * 19) % 26);
  const duration = 11 + ((i * 7) % 12);
  const delay = -((i * 2.3) % 16);
  return { id: i, left, size, duration, delay };
});

// Original Ranking welcome band (logo, show name, universal QR) + rich moving TV-studio backdrop
export default function ClassicIntroduction({
  showname,
  city,
  qrCodeUrl,
}: {
  showname: string;
  city: string;
  qrCodeUrl: string;
  joinUrl?: string;
  shortCode?: string;
}) {
  const pack = useActiveShowPack();
  const mediaOrigin = useDisplayMediaOrigin();
  const isChristmas = pack.id === 'christmas';

  const stageBase = isChristmas
    ? 'radial-gradient(ellipse at top, #0c235c 0%, #050d26 100%)'
    : 'radial-gradient(ellipse at top, #1b1464 0%, #090628 100%)';

  const blobA = isChristmas
    ? 'radial-gradient(circle, rgba(37, 99, 235, 0.62) 0%, rgba(37, 99, 235, 0) 68%)'
    : 'radial-gradient(circle, rgba(255, 45, 134, 0.62) 0%, rgba(255, 45, 134, 0) 68%)';
  const blobB = isChristmas
    ? 'radial-gradient(circle, rgba(56, 189, 248, 0.42) 0%, rgba(56, 189, 248, 0) 68%)'
    : 'radial-gradient(circle, rgba(139, 92, 246, 0.62) 0%, rgba(139, 92, 246, 0) 68%)';
  const blobC = isChristmas
    ? 'radial-gradient(circle, rgba(250, 204, 21, 0.34) 0%, rgba(250, 204, 21, 0) 68%)'
    : 'radial-gradient(circle, rgba(56, 189, 248, 0.38) 0%, rgba(56, 189, 248, 0) 68%)';

  return (
    <>
      {/* Rich animated TV-studio stage background (pure jewel tones, no flashing) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" style={{ background: stageBase }}>
        {/* Slowly rotating subtle stage sunburst */}
        <div
          className="absolute top-1/2 left-1/2 w-[180vmax] h-[180vmax] opacity-25"
          style={{
            background: isChristmas
              ? 'repeating-conic-gradient(from 0deg, rgba(255,215,106,0.18) 0deg 10deg, transparent 10deg 30deg)'
              : 'repeating-conic-gradient(from 0deg, rgba(255,105,180,0.16) 0deg 10deg, transparent 10deg 30deg)',
            animation: 'stageConicSpin 48s linear infinite',
          }}
        />

        {/* Drifting aurora light clouds */}
        <div
          className="absolute -top-[20%] -left-[12%] w-[68vw] h-[68vw] rounded-full blur-3xl"
          style={{ background: blobA, animation: 'stageBlobA 16s ease-in-out infinite' }}
        />
        <div
          className="absolute -bottom-[24%] -right-[10%] w-[64vw] h-[64vw] rounded-full blur-3xl"
          style={{ background: blobB, animation: 'stageBlobB 20s ease-in-out infinite' }}
        />
        <div
          className="absolute top-[18%] left-[26%] w-[52vw] h-[52vw] rounded-full blur-3xl"
          style={{ background: blobC, animation: 'stageBlobC 18s ease-in-out infinite' }}
        />

        {/* Sweeping diagonal studio light beams */}
        <div
          className="absolute -top-[35%] left-[12%] w-[28vw] h-[160vh] blur-2xl"
          style={{
            background: isChristmas
              ? 'linear-gradient(180deg, rgba(255,215,106,0.28) 0%, rgba(255,215,106,0) 75%)'
              : 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,45,134,0) 75%)',
            transformOrigin: 'top center',
            animation: 'stageBeamSweep 14s ease-in-out infinite',
          }}
        />
        <div
          className="absolute -top-[35%] right-[14%] w-[26vw] h-[160vh] blur-2xl"
          style={{
            background: isChristmas
              ? 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(220,38,80,0) 75%)'
              : 'linear-gradient(180deg, rgba(168,85,247,0.28) 0%, rgba(168,85,247,0) 75%)',
            transformOrigin: 'top center',
            animation: 'stageBeamSweep 17s ease-in-out infinite reverse',
          }}
        />

        {/* Floating luminous bokeh orbs / winter starlight */}
        {STAGE_ORBS.map((orb) => {
          const isWarm = orb.id % 3 === 0;
          const isSnow = isChristmas && orb.id % 2 === 1;
          return (
            <span
              key={orb.id}
              className="absolute rounded-full"
              style={{
                left: `${orb.left}%`,
                top: 0,
                width: `${isSnow ? Math.max(5, Math.round(orb.size * 0.42)) : orb.size}px`,
                height: `${isSnow ? Math.max(5, Math.round(orb.size * 0.42)) : orb.size}px`,
                background: isSnow
                  ? 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0) 72%)'
                  : isWarm
                  ? 'radial-gradient(circle, rgba(255,215,106,0.85) 0%, rgba(255,215,106,0) 70%)'
                  : 'radial-gradient(circle, rgba(255,140,210,0.75) 0%, rgba(255,140,210,0) 70%)',
                filter: isSnow ? 'blur(0.5px)' : 'blur(2px)',
                animation: `${isSnow ? 'stageSnowFall' : 'stageFloatUp'} ${orb.duration}s linear ${orb.delay}s infinite`,
              }}
            />
          );
        })}

        {/* Soft edge vignette so team columns stay crisp and readable */}
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,0.48) 100%)',
          }}
        />
      </div>

      {/* Header Band */}
      <div
        className="relative z-10 w-full h-36 bg-cover bg-center bg-no-repeat flex items-center justify-between px-6"
        style={{ backgroundImage: 'url(/assets/band.webp)', marginTop: '10px' }}
      >
        <div className="flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveDisplayMedia(showMediaUrl(pack.logo, pack.id), mediaOrigin)}
            alt={pack.name}
            className="h-28 w-auto object-contain"
          />
        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <p className="text-xl md:text-2xl text-white/90 mb-0" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}>
            Quizmaster Klaas presenteert
          </p>
          <h1 className="text-3xl md:text-5xl font-bold text-white mb-0" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}>
            {showname} - {city}
          </h1>
          <p className="text-xl md:text-2xl text-white/90" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}>
            De teams van vandaag zijn:
          </p>
        </div>

        {/* Universal QR Code filling the white frame cleanly */}
        <div className="z-20 w-32 h-32 rounded-xl overflow-hidden bg-white shadow-[0_8px_24px_rgba(0,0,0,0.55)] shrink-0">
          {qrCodeUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={qrCodeUrl}
              alt="Join Game QR Code"
              className="w-full h-full object-cover scale-[1.12]"
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
