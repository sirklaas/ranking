'use client';

import Image from 'next/image';

export default function Introduction({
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
  const joinLabel = joinUrl ? joinUrl.replace(/^https?:\/\//i, '') : '';
  return (
    <>
          {/* Animated Halloween background */}
          <div className="absolute inset-0 bg-gradient-to-br from-purple-950 via-zinc-950 to-orange-950 opacity-80 animate-pulse"></div>

          {/* Horizontal Band with Background + Overlaid Text and Spooky Logo */}
          <div
            className="relative z-10 w-full h-32 bg-cover bg-center bg-no-repeat flex items-center justify-between px-6 border-b border-orange-500/30"
            style={{
              backgroundImage: 'url(/assets/band.webp)',
              marginTop: '10px'
            }}
          >
            {/* Spooky Logo - Left side of band */}
            <div className="flex items-center space-x-3">
              <span className="text-4xl animate-bounce">🎃</span>
              <div className="flex flex-col">
                <span
                  className="text-orange-500 text-3xl font-normal uppercase tracking-wider leading-none"
                  style={{
                    fontFamily: '"BrewHouse-Aged", "BrewHouse", sans-serif',
                    textShadow: '0 0 20px rgba(255, 117, 24, 0.9), 0 0 35px rgba(255, 69, 0, 0.8)'
                  }}
                >
                  Creepy Ranking
                </span>
                <span className="text-[11px] font-mono tracking-[0.3em] text-orange-300 uppercase">
                  Halloween Edition
                </span>
              </div>
            </div>

            {/* Centered Text Overlay */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <p className="text-xl md:text-2xl text-orange-300/90 mb-0 font-medium" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                Quizmaster Klaas presenteert
              </p>
              <h1 className="text-3xl md:text-5xl font-bold text-white mb-0 uppercase tracking-wide" style={{ fontFamily: '"BrewHouse-Aged", "BrewHouse", sans-serif', textShadow: '0 0 15px rgba(255,117,24,0.6)' }}>
                {showname} - {city}
              </h1>
              <p className="text-xl md:text-2xl text-orange-200/90 font-medium" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                De teams van vandaag zijn:
              </p>
            </div>

            {/* QR Code + plain-text join backup - Right side of band */}
            <div className="flex items-center gap-2.5 z-20">
              {(shortCode || joinLabel) && (
                <div className="hidden lg:flex flex-col items-end text-right bg-black/75 backdrop-blur-sm px-3 py-1.5 rounded-lg border border-orange-500/40 text-white">
                  <span className="text-[10px] uppercase tracking-widest text-orange-300 font-bold">Scan of ga naar</span>
                  {joinLabel && <span className="text-xs font-mono text-orange-100">{joinLabel}</span>}
                  {shortCode && <span className="text-sm font-mono font-extrabold text-orange-400">Code: {shortCode}</span>}
                </div>
              )}
              <div className="bg-white p-2 rounded-lg shadow-lg">
                {qrCodeUrl ? (
                  <Image
                    src={qrCodeUrl}
                    alt="Join Game QR Code"
                    width={112}
                    height={112}
                    className="w-28 h-28"
                    unoptimized
                  />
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
