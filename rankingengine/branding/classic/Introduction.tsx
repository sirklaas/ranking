'use client';

import Image from 'next/image';
import { useActiveShowPack } from '../../activeShow.ts';
import { showMediaUrl } from '../../packs.ts';
import { resolveDisplayMedia, useDisplayMediaOrigin } from '@/lib/displayMedia';

// The original Ranking welcome band (logo, show name, QR code + plain-text join backup).
export default function ClassicIntroduction({
  showname,
  city,
  qrCodeUrl,
  joinUrl,
  shortCode,
}: {
  showname: string;
  city: string;
  qrCodeUrl: string;
  joinUrl?: string;
  shortCode?: string;
}) {
  const pack = useActiveShowPack();
  const mediaOrigin = useDisplayMediaOrigin();
  const joinLabel = joinUrl ? joinUrl.replace(/^https?:\/\//i, '') : '';
  return (
    <>
      <div className="absolute inset-0 opacity-70 animate-pulse" style={{ background: pack.colors.background }}></div>

      <div
        className="relative z-10 w-full h-32 bg-cover bg-center bg-no-repeat flex items-center justify-between px-6"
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

        <div className="flex items-center gap-2.5 z-20">
          {(shortCode || joinLabel) && (
            <div className="hidden lg:flex flex-col items-end text-right bg-black/65 backdrop-blur-sm px-3 py-1.5 rounded-lg border border-white/25 text-white">
              <span className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">Scan of ga naar</span>
              {joinLabel && <span className="text-xs font-mono text-white/95">{joinLabel}</span>}
              {shortCode && <span className="text-sm font-mono font-extrabold text-amber-300">Code: {shortCode}</span>}
            </div>
          )}
          <div className="bg-white p-2 rounded-lg shadow-lg">
            {qrCodeUrl ? (
              <Image src={qrCodeUrl} alt="Join Game QR Code" width={112} height={112} className="w-28 h-28" unoptimized />
            ) : (
              <div className="w-28 h-28 grid place-items-center text-xs font-mono font-bold text-black text-center px-1">
                {shortCode || 'Laden...'}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
