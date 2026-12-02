'use client';

const SPOOKY_EMBERS = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  left: ((i * 41 + 7) % 94) + 3,
  size: 7 + ((i * 17) % 20),
  duration: 10 + ((i * 5) % 11),
  delay: -((i * 2.1) % 14),
}));

export default function Introduction({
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
  return (
    <>
      {/* Moving Halloween stage atmosphere (drifting fog, beams, rising embers — no flashing) */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at top, #2d0a3d 0%, #0d0115 100%)' }}
      >
        <div
          className="absolute -top-[20%] -left-[12%] w-[68vw] h-[68vw] rounded-full blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(255, 117, 24, 0.42) 0%, rgba(255, 117, 24, 0) 68%)',
            animation: 'stageBlobA 16s ease-in-out infinite',
          }}
        />
        <div
          className="absolute -bottom-[22%] -right-[10%] w-[64vw] h-[64vw] rounded-full blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(147, 51, 234, 0.5) 0%, rgba(147, 51, 234, 0) 68%)',
            animation: 'stageBlobB 20s ease-in-out infinite',
          }}
        />
        <div
          className="absolute -top-[35%] left-[18%] w-[26vw] h-[160vh] blur-2xl"
          style={{
            background: 'linear-gradient(180deg, rgba(255, 117, 24, 0.24) 0%, rgba(255, 117, 24, 0) 75%)',
            transformOrigin: 'top center',
            animation: 'stageBeamSweep 15s ease-in-out infinite',
          }}
        />
        {SPOOKY_EMBERS.map((ember) => (
          <span
            key={ember.id}
            className="absolute rounded-full"
            style={{
              left: `${ember.left}%`,
              top: 0,
              width: `${ember.size}px`,
              height: `${ember.size}px`,
              background:
                ember.id % 2 === 0
                  ? 'radial-gradient(circle, rgba(255, 138, 43, 0.85) 0%, rgba(255, 138, 43, 0) 70%)'
                  : 'radial-gradient(circle, rgba(192, 132, 252, 0.72) 0%, rgba(192, 132, 252, 0) 70%)',
              filter: 'blur(1.5px)',
              animation: `stageFloatUp ${ember.duration}s linear ${ember.delay}s infinite`,
            }}
          />
        ))}
        <div
          className="absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.52) 100%)' }}
        />
      </div>

      {/* Horizontal Band with Background + Overlaid Text and Spooky Logo */}
      <div
        className="relative z-10 w-full h-36 bg-cover bg-center bg-no-repeat flex items-center justify-between px-6 border-b border-orange-500/30"
        style={{
          backgroundImage: 'url(/assets/band.webp)',
          marginTop: '10px',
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
                textShadow: '0 0 20px rgba(255, 117, 24, 0.9), 0 0 35px rgba(255, 69, 0, 0.8)',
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
          <h1
            className="text-3xl md:text-5xl font-bold text-white mb-0 uppercase tracking-wide"
            style={{ fontFamily: '"BrewHouse-Aged", "BrewHouse", sans-serif', textShadow: '0 0 15px rgba(255,117,24,0.6)' }}
          >
            {showname} - {city}
          </h1>
          <p className="text-xl md:text-2xl text-orange-200/90 font-medium" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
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
