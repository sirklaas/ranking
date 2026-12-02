'use client';

import { useEffect, useRef } from 'react';

/**
 * Round opener title, played after the shared logo trailer. Rebuilds the second half of the original
 * Ranking trailers in code so every round can have its own text:
 *   - purple "liquid" backdrop with glowing veins fades in over the frozen logo frame
 *   - the small label is typed letter by letter with a caret
 *   - the title is revealed left to right behind a cloud of glitter
 *   - the subtitle (orange) is drawn as an outline with flying hairlines, then fills in
 * Holds on its last frame until the presenter moves on.
 *
 * Timings (ms from the moment the trailer freezes, 9.0 s into the trailer) follow the original
 * trailers so they land on the music (`TrailerTitle.m4a`, cut from the same point).
 * Display is silent; pass `musicUrl` + `withAudio` on the presenter.
 */

const T = {
  bgIn: 500,
  bgDur: 900,
  labelStart: 750,
  labelEnd: 3700,
  caretOff: 5200,
  titleStart: 6000,
  titleDur: 1500,
  subStart: 8500,
  subDur: 1250,
};

/** Subtitle colour: a clean warm orange (presenter-button orange, lifted so it doesn't go muddy on purple). */
const SUB_COLOR = '#ffb454';
const FONT = '"Montserrat", "Barlow", system-ui, sans-serif';
const TITLE_SIZE = 17; // cqh
const TITLE_FONT = '"Baloo", "Montserrat", system-ui, sans-serif';

interface Props {
  label: string;
  title: string;
  subtitle?: string;
  /** Trailer soundtrack on the same timeline as the logo trailer (`TrailerTitle.m4a`). */
  musicUrl?: string;
  /** Where the trailer video stopped (s): the music picks up exactly there, so nothing plays twice. */
  musicStartAt?: number;
  withAudio?: boolean;
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** One frame of the purple backdrop: soft blobs plus thin glowing veins (low-res, scaled up by CSS). */
function drawPlasma(img: ImageData, w: number, h: number, t: number) {
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const ny = (y / h) * 1.8;
    for (let x = 0; x < w; x++) {
      const nx = (x / w) * 3.2;
      const f =
        Math.sin(nx * 1.7 + t * 1.3) +
        Math.sin(ny * 2.3 - t) +
        Math.sin((nx + ny) * 1.25 + t * 0.7) +
        Math.sin(Math.hypot(nx - 1.6 + Math.sin(t * 0.6) * 0.6, ny - 0.9) * 2.6 - t * 1.1);
      const shade = 0.5 + 0.5 * Math.sin(f * 0.8 + 1);
      const vein = Math.pow(1 - Math.abs(Math.sin(f * 1.35)), 14);
      const dx = x / w - 0.5;
      const dy = y / h - 0.5;
      const vig = 1 - 0.9 * (dx * dx + dy * dy);
      const i = (y * w + x) * 4;
      d[i] = Math.min(255, (40 + shade * 120 + vein * 95) * vig);
      d[i + 1] = Math.min(255, (6 + shade * 30 + vein * 120) * vig);
      d[i + 2] = Math.min(255, (165 + shade * 75 + vein * 40) * vig);
      d[i + 3] = 255;
    }
  }
}

export default function RoundTitleSequence({ label, title, subtitle, musicUrl, musicStartAt = 0, withAudio = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const bg = useRef<HTMLCanvasElement>(null);
  const fx = useRef<HTMLCanvasElement>(null);
  const labelText = useRef<HTMLSpanElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const subWrap = useRef<HTMLDivElement>(null);
  const subOutline = useRef<HTMLSpanElement>(null);
  const subFill = useRef<HTMLSpanElement>(null);
  const hairlines = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const el = root.current;
    const bgc = bg.current;
    const fxc = fx.current;
    const nm = name.current;
    if (!el || !bgc || !fxc || !nm || !labelText.current || !caret.current) return;
    const bctx = bgc.getContext('2d');
    const fctx = fxc.getContext('2d');
    if (!bctx || !fctx) return;

    const PW = 160;
    const PH = 90;
    bgc.width = PW;
    bgc.height = PH;
    const img = bctx.createImageData(PW, PH);

    let raf = 0;
    let lastPlasma = -1e9;
    let lastSpawn = 0;
    const particles: Particle[] = [];
    const start = performance.now();
    // Title geometry, measured once the font is ready
    let geo: { left: number; top: number; width: number; height: number } | null = null;

    const measure = () => {
      // Long titles shrink to fit the width
      nm.style.fontSize = `${TITLE_SIZE}cqh`;
      const range = document.createRange();
      range.selectNodeContents(nm);
      const avail = el.clientWidth * 0.9;
      const w = range.getBoundingClientRect().width;
      if (w > avail) nm.style.fontSize = `calc(${TITLE_SIZE}cqh * ${Math.max(0.3, avail / w).toFixed(3)})`;
      const r = range.getBoundingClientRect();
      const rr = el.getBoundingClientRect();
      geo = { left: r.left - rr.left, top: r.top - rr.top, width: r.width, height: r.height };
      fxc.width = el.clientWidth;
      fxc.height = el.clientHeight;
    };
    void (document.fonts?.ready ?? Promise.resolve())
      // fonts.ready resolves before an unused face loads; ask for the face explicitly
      .then(() => Promise.all([document.fonts?.load?.('400 40px Baloo'), document.fonts?.load?.('500 40px Montserrat')]).catch(() => undefined))
      .then(measure);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const e = now - start;

      // Backdrop (30 fps is plenty for slow liquid)
      if (now - lastPlasma > 33) {
        lastPlasma = now;
        drawPlasma(img, PW, PH, (now / 1000) * 0.35);
        bctx.putImageData(img, 0, 0);
      }
      el.style.opacity = String(clamp01((e - T.bgIn) / T.bgDur));

      // Label: typed with a blinking caret
      const n = Math.round(clamp01((e - T.labelStart) / (T.labelEnd - T.labelStart)) * label.length);
      const typed = label.slice(0, n);
      if (labelText.current!.textContent !== typed) labelText.current!.textContent = typed;
      const caretOn = e >= T.labelStart && e < T.caretOff && (e < T.labelEnd || Math.floor(e / 350) % 2 === 0);
      caret.current!.style.opacity = caretOn ? '1' : '0';

      // Title: wipe left to right behind a glitter cloud
      const p = clamp01((e - T.titleStart) / T.titleDur);
      nm.style.clipPath = `inset(-30% ${((1 - p) * 100).toFixed(2)}% -30% 0)`;
      fctx.clearRect(0, 0, fxc.width, fxc.height);
      if (geo) {
        const g = geo;
        const front = g.left + g.width * p;
        if (p > 0 && p < 1) {
          // a soft white glow riding the front
          const cy = g.top + g.height / 2;
          const glow = fctx.createRadialGradient(front, cy, 0, front, cy, g.height * 0.9);
          glow.addColorStop(0, 'rgba(255,255,255,0.55)');
          glow.addColorStop(1, 'rgba(255,255,255,0)');
          fctx.fillStyle = glow;
          fctx.fillRect(front - g.height, g.top - g.height * 0.4, g.height * 2, g.height * 1.8);
          // spawn glitter at the front
          const count = Math.min(40, Math.round((now - lastSpawn) * 0.9));
          lastSpawn = now;
          for (let i = 0; i < count; i++) {
            particles.push({
              x: front + (Math.random() - 0.3) * g.height * 0.6,
              y: g.top + Math.random() * g.height,
              vx: (Math.random() - 0.2) * 0.12 * g.height,
              vy: (Math.random() - 0.5) * 0.12 * g.height,
              life: 0,
              max: 350 + Math.random() * 650,
              r: Math.max(1, g.height * (0.008 + Math.random() * 0.025)),
            });
          }
        } else {
          lastSpawn = now;
        }
        fctx.globalCompositeOperation = 'lighter';
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.life += 16;
          if (pt.life > pt.max) { particles.splice(i, 1); continue; }
          const k = pt.life / pt.max;
          pt.x += pt.vx * 0.016;
          pt.y += pt.vy * 0.016;
          const a = (1 - k) * (0.6 + 0.4 * Math.sin(pt.life * 0.05 + i));
          fctx.fillStyle = `rgba(255,255,255,${(a * 0.22).toFixed(3)})`;
          fctx.beginPath(); fctx.arc(pt.x, pt.y, pt.r * 3, 0, Math.PI * 2); fctx.fill();
          fctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
          fctx.beginPath(); fctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); fctx.fill();
        }
        fctx.globalCompositeOperation = 'source-over';
      }

      // Subtitle: outline drawn with flickering hairlines, then fills in
      if (subWrap.current && subOutline.current && subFill.current) {
        const q = clamp01((e - T.subStart) / T.subDur);
        subWrap.current.style.visibility = e >= T.subStart ? 'visible' : 'hidden';
        const reveal = clamp01(q * 1.6);
        const flicker = q > 0 && q < 0.6 ? (Math.random() > 0.35 ? 1 : 0.25) : 1;
        subOutline.current.style.clipPath = `inset(-20% ${((1 - reveal) * 100).toFixed(2)}% -20% 0)`;
        subOutline.current.style.opacity = String(flicker * (1 - clamp01((q - 0.8) / 0.2)));
        subFill.current.style.opacity = String(clamp01((q - 0.45) / 0.55));
        hairlines.current.forEach((h, i) => {
          if (!h) return;
          const s = clamp01(q * 1.3 - i * 0.15);
          h.style.transform = `translateX(${(-40 + s * 150).toFixed(1)}%)`;
          h.style.opacity = q > 0 && q < 1 ? '0.85' : '0';
        });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [label, title, subtitle]);

  // Presenter only: the rest of the trailer soundtrack plays under the title.
  useEffect(() => {
    if (!musicUrl || !withAudio) return;
    const audio = new Audio(musicUrl);
    audio.volume = 1;
    audio.preload = 'auto';
    let cancelled = false;
    const go = () => {
      if (cancelled) return;
      audio.currentTime = musicStartAt;
      audio.play().catch(() => {});
    };
    if (audio.readyState >= 1) go();
    else audio.addEventListener('loadedmetadata', go, { once: true });
    return () => {
      cancelled = true;
      audio.pause();
      audio.src = '';
    };
    // musicStartAt is read once when the title starts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicUrl, withAudio]);

  return (
    <div
      ref={root}
      className="absolute inset-0 z-[45] overflow-hidden select-none pointer-events-none"
      style={{ opacity: 0, background: '#2a0a8a', fontFamily: FONT, containerType: 'size' }}
    >
      <canvas ref={bg} aria-hidden className="absolute inset-0 w-full h-full" style={{ filter: 'blur(3px)', transform: 'scale(1.06)' }} />
      <canvas ref={fx} aria-hidden className="absolute inset-0 w-full h-full" style={{ zIndex: 2 }} />

      {/* Sized in container units so it fits the Display and the small presenter preview alike */}
      <div className="absolute" style={{ left: '5cqw', top: '17cqh', zIndex: 1 }}>
        <span className="uppercase whitespace-nowrap" style={{ color: '#fff', fontWeight: 500, fontSize: '4.4cqh', letterSpacing: '0.01em' }}>
          <span ref={labelText} />
          <span ref={caret} style={{ opacity: 0, fontWeight: 400, marginLeft: '0.05em' }}>|</span>
        </span>
      </div>

      <div className="absolute" style={{ left: '5cqw', top: '27cqh', zIndex: 1 }}>
        <span
          ref={name}
          className="block uppercase whitespace-nowrap"
          style={{
            color: '#fff',
            fontFamily: TITLE_FONT,
            fontWeight: 400,
            fontSize: `${TITLE_SIZE}cqh`,
            lineHeight: 1.05,
            letterSpacing: '0.01em',
            clipPath: 'inset(-30% 100% -30% 0)',
            textShadow: '0 0.04em 0.25em rgba(30, 0, 80, 0.35)',
          }}
        >
          {title}
        </span>
      </div>

      {subtitle && (
        <div ref={subWrap} className="absolute" style={{ left: '5cqw', top: '60cqh', zIndex: 1, visibility: 'hidden' }}>
          <div className="relative" style={{ fontFamily: TITLE_FONT, fontWeight: 400, fontSize: '6cqh', lineHeight: 1.2 }}>
            <span ref={subFill} className="block whitespace-nowrap" style={{ color: SUB_COLOR, opacity: 0, textShadow: '0 0.05em 0 rgba(120, 40, 0, 0.6), 0 0.08em 0.2em rgba(40, 0, 90, 0.5)' }}>{subtitle}</span>
            <span ref={subOutline} className="absolute inset-0 block whitespace-nowrap" style={{ color: 'transparent', WebkitTextStroke: `1px ${SUB_COLOR}` }}>
              {subtitle}
            </span>
            {[0.05, 0.55, 0.95].map((top, i) => (
              <span
                key={i}
                ref={(h) => { hairlines.current[i] = h; }}
                className="absolute block"
                style={{ top: `${top * 100}%`, left: '-10%', width: '70%', height: 1, background: 'rgba(255,255,255,0.8)', opacity: 0 }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
