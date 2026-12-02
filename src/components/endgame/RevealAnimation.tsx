"use client";

import { useEffect, useRef } from "react";
import type { EndgameCard } from "@/modules/fases/De Finale/20-01/endgameData";
import { playEndgameRevealSuite } from "./sfx";
import { resolveDisplayMedia, useDisplayMediaOrigin } from "@/lib/displayMedia";

interface RevealAnimationProps {
  card: EndgameCard;
  withAudio?: boolean;
}

interface Shard {
  origCX: number;
  origCY: number;
  pts: Array<{ x: number; y: number }>;
  vx: number;
  vy: number;
  vz: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
}

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxLife: number;
  life: number;
  color: string;
}

const STAGE_W = 1920;
const STAGE_H = 1080;
const CARD_SIZE = 600;
const T_SHATTER_END = 1.6;
const T_TICKET_START = 0.6;
const T_WIPE_START = 1.6;
const T_WIPE_END = 3.8;

function buildShards(): Shard[] {
  const shards: Shard[] = [];
  const cols = 8;
  const rows = 8;
  const cellW = CARD_SIZE / cols;
  const cellH = CARD_SIZE / rows;
  const points: Array<Array<{ x: number; y: number }>> = [];

  for (let r = 0; r <= rows; r++) {
    points[r] = [];
    for (let c = 0; c <= cols; c++) {
      const jitterX = c === 0 || c === cols ? 0 : (Math.random() - 0.5) * cellW * 0.75;
      const jitterY = r === 0 || r === rows ? 0 : (Math.random() - 0.5) * cellH * 0.75;
      points[r][c] = { x: c * cellW + jitterX, y: r * cellH + jitterY };
    }
  }

  const addShard = (pts: Array<{ x: number; y: number }>) => {
    const cx = (pts[0].x + pts[1].x + pts[2].x) / 3;
    const cy = (pts[0].y + pts[1].y + pts[2].y) / 3;
    const angle = Math.atan2(cy - CARD_SIZE / 2, cx - CARD_SIZE / 2);
    const speed = 400 + Math.random() * 650;
    shards.push({
      origCX: cx,
      origCY: cy,
      pts: pts.map((p) => ({ x: p.x - cx, y: p.y - cy })),
      vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 160,
      vy: Math.sin(angle) * speed - 160 + (Math.random() - 0.5) * 120,
      vz: 350 + Math.random() * 700,
      rotSpeedX: (Math.random() - 0.5) * 8,
      rotSpeedY: (Math.random() - 0.5) * 9,
      rotSpeedZ: (Math.random() - 0.5) * 6,
    });
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p1 = points[r][c];
      const p2 = points[r][c + 1];
      const p3 = points[r + 1][c];
      const p4 = points[r + 1][c + 1];
      if (Math.random() > 0.5) {
        addShard([p1, p2, p3]);
        addShard([p2, p4, p3]);
      } else {
        addShard([p1, p2, p4]);
        addShard([p1, p4, p3]);
      }
    }
  }
  return shards;
}

function renderOutcomeLine(raw: string) {
  const match = raw.match(/^(.*)<span[^>]*>([^<]+)<\/span>(.*)$/i);
  if (!match) return raw;
  return (
    <>
      {match[1]}
      <span style={{ fontSize: "1.32em", fontWeight: 900, margin: "0 2px" }}>{match[2]}</span>
      {match[3]}
    </>
  );
}

/**
 * Ported from /pub: 3D glass shatter + golden ticket + spinning star + sparkle wipe reveal.
 * Display runs visuals silent by default while Presenter plays PA audio via sfx.ts.
 */
export default function RevealAnimation({ card, withAudio = false }: RevealAnimationProps) {
  const mediaOrigin = useDisplayMediaOrigin();
  const shatterRef = useRef<HTMLCanvasElement | null>(null);
  const particleRef = useRef<HTMLCanvasElement | null>(null);
  const ticketRef = useRef<HTMLDivElement | null>(null);
  const wipeRectRef = useRef<SVGRectElement | null>(null);
  const starGroupRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    const shatterCanvas = shatterRef.current;
    const particleCanvas = particleRef.current;
    const ticketEl = ticketRef.current;
    const wipeRect = wipeRectRef.current;
    const starGroup = starGroupRef.current;
    if (!shatterCanvas || !particleCanvas || !ticketEl || !wipeRect) return;

    const shatterCtx = shatterCanvas.getContext("2d");
    const particleCtx = particleCanvas.getContext("2d");
    if (!shatterCtx || !particleCtx) return;

    const shards = buildShards();
    const sparkles: Sparkle[] = [];
    for (let i = 0; i < 75; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = Math.random() * 580 + 180;
      sparkles.push({
        x: STAGE_W / 2,
        y: STAGE_H / 2,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 120,
        size: Math.random() * 7 + 2.5,
        maxLife: Math.random() * 0.9 + 0.4,
        life: 0,
        color: Math.random() > 0.35 ? "#f59e0b" : "#ffffff",
      });
    }

    const cardImg = new Image();
    cardImg.crossOrigin = "anonymous";
    cardImg.src = resolveDisplayMedia(card.image, mediaOrigin);

    const stopSfx = withAudio ? playEndgameRevealSuite() : () => {};

    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;

    const tick = (now: number) => {
      const t = (now - startMs) / 1000;
      const dt = Math.min(0.05, (now - prevMs) / 1000);
      prevMs = now;

      shatterCtx.clearRect(0, 0, STAGE_W, STAGE_H);
      if (t <= T_SHATTER_END && cardImg.complete && cardImg.naturalWidth > 0) {
        const progress = t / T_SHATTER_END;
        const alpha = Math.max(0, 1 - Math.pow(progress, 2.1));
        if (alpha > 0.01) {
          if (t < 0.22) {
            const f = 1 - t / 0.22;
            shatterCtx.save();
            shatterCtx.globalCompositeOperation = "lighter";
            const flash = shatterCtx.createRadialGradient(
              STAGE_W / 2,
              STAGE_H / 2,
              0,
              STAGE_W / 2,
              STAGE_H / 2,
              520
            );
            flash.addColorStop(0, `rgba(255,245,220,${0.85 * f})`);
            flash.addColorStop(0.4, `rgba(255,190,90,${0.35 * f})`);
            flash.addColorStop(1, "rgba(255,160,60,0)");
            shatterCtx.fillStyle = flash;
            shatterCtx.fillRect(0, 0, STAGE_W, STAGE_H);
            shatterCtx.strokeStyle = `rgba(255,255,255,${0.7 * f})`;
            shatterCtx.lineWidth = 6 * f + 1;
            shatterCtx.beginPath();
            shatterCtx.arc(STAGE_W / 2, STAGE_H / 2, 120 + (1 - f) * 700, 0, Math.PI * 2);
            shatterCtx.stroke();
            shatterCtx.restore();
          }
          const originX = (STAGE_W - CARD_SIZE) / 2;
          const originY = (STAGE_H - CARD_SIZE) / 2;
          const focalLength = 800;
          for (const s of shards) {
            const curZ = s.vz * t;
            const scale3D = focalLength / Math.max(10, focalLength - curZ);
            if (scale3D <= 0 || scale3D > 8) continue;
            const curX = originX + s.origCX + s.vx * t;
            const curY = originY + s.origCY + s.vy * t + 420 * t * t;
            shatterCtx.save();
            shatterCtx.globalAlpha = alpha;
            shatterCtx.translate(curX, curY);
            shatterCtx.scale(
              scale3D * Math.cos(s.rotSpeedX * t),
              scale3D * Math.cos(s.rotSpeedY * t)
            );
            shatterCtx.rotate(s.rotSpeedZ * t);
            shatterCtx.beginPath();
            shatterCtx.moveTo(s.pts[0].x, s.pts[0].y);
            shatterCtx.lineTo(s.pts[1].x, s.pts[1].y);
            shatterCtx.lineTo(s.pts[2].x, s.pts[2].y);
            shatterCtx.closePath();
            shatterCtx.clip();
            shatterCtx.drawImage(cardImg, -s.origCX, -s.origCY, CARD_SIZE, CARD_SIZE);

            const sheen = shatterCtx.createLinearGradient(-70, -70, 70, 70);
            sheen.addColorStop(0, `rgba(255,255,255,${0.42 * alpha})`);
            sheen.addColorStop(0.45, `rgba(170,215,255,${0.07 * alpha})`);
            sheen.addColorStop(1, `rgba(255,190,110,${0.28 * alpha})`);
            shatterCtx.fillStyle = sheen;
            shatterCtx.fillRect(-90, -90, 180, 180);

            const crack = Math.max(0, 1 - t / 0.3);
            shatterCtx.strokeStyle = `rgba(255, 255, 255, ${alpha * (0.55 + 0.4 * crack)})`;
            shatterCtx.lineWidth = 1.6 + 3 * crack;
            shatterCtx.stroke();
            shatterCtx.restore();
          }
        }
      }

      particleCtx.clearRect(0, 0, STAGE_W, STAGE_H);
      if (t >= T_TICKET_START) {
        const fastFade = Math.min(1, (t - T_TICKET_START) / 0.22);
        const entrance = Math.min(1, (t - T_TICKET_START) / 0.8);
        const overshoot = 1 + 0.12 * Math.sin(entrance * Math.PI) * (1 - entrance);
        const scale = 0.92 + 0.08 * entrance * overshoot;
        ticketEl.style.opacity = fastFade.toFixed(3);
        ticketEl.style.transform = `scale(${scale.toFixed(4)})`;

        let wipeProgress = 0;
        if (t >= T_WIPE_END) wipeProgress = 1;
        else if (t >= T_WIPE_START) wipeProgress = (t - T_WIPE_START) / (T_WIPE_END - T_WIPE_START);
        wipeRect.setAttribute("width", String(wipeProgress * 676));

        if (starGroup) {
          if (t <= T_WIPE_END) {
            const u = (t - T_TICKET_START) / (T_WIPE_END - T_TICKET_START);
            const angle = -2880 * Math.pow(1 - u, 3.5);
            starGroup.setAttribute("transform", `translate(483, 410) rotate(${angle.toFixed(2)})`);
          } else {
            starGroup.setAttribute("transform", "translate(483, 410) rotate(0)");
          }
        }

        if (wipeProgress > 0 && wipeProgress < 1) {
          const wipeX = 622 + wipeProgress * 676;
          if (Math.random() < 0.7) {
            sparkles.push({
              x: wipeX + (Math.random() - 0.5) * 20,
              y: 360 + Math.random() * 360,
              vx: (Math.random() - 0.5) * 140,
              vy: (Math.random() - 0.5) * 140 - 40,
              size: Math.random() * 5 + 2,
              maxLife: Math.random() * 0.5 + 0.25,
              life: 0,
              color: Math.random() > 0.4 ? "#fde047" : "#ffffff",
            });
          }
          particleCtx.save();
          particleCtx.globalCompositeOperation = "lighter";
          const grad = particleCtx.createLinearGradient(wipeX - 35, 0, wipeX + 35, 0);
          grad.addColorStop(0, "rgba(232, 121, 249, 0)");
          grad.addColorStop(0.5, "rgba(255, 255, 255, 0.9)");
          grad.addColorStop(1, "rgba(232, 121, 249, 0)");
          particleCtx.fillStyle = grad;
          particleCtx.fillRect(wipeX - 30, 340, 60, 400);
          particleCtx.restore();
        }
      } else {
        ticketEl.style.opacity = "0";
        wipeRect.setAttribute("width", "0");
      }

      for (let i = sparkles.length - 1; i >= 0; i--) {
        const p = sparkles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sparkles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 320 * dt;
        const a = 1 - p.life / p.maxLife;
        particleCtx.save();
        particleCtx.globalAlpha = a;
        particleCtx.fillStyle = p.color;
        particleCtx.beginPath();
        particleCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        particleCtx.fill();
        particleCtx.restore();
      }

      if (t < T_WIPE_END + 1.2 || sparkles.length > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      stopSfx();
    };
  }, [card, withAudio, mediaOrigin]);

  const accentColor = card.color || "#5B215C";

  return (
    <>
      <canvas
        ref={shatterRef}
        width={STAGE_W}
        height={STAGE_H}
        style={{ position: "absolute", left: 0, top: 0, width: STAGE_W, height: STAGE_H, zIndex: 20 }}
      />
      <canvas
        ref={particleRef}
        width={STAGE_W}
        height={STAGE_H}
        style={{ position: "absolute", left: 0, top: 0, width: STAGE_W, height: STAGE_H, zIndex: 30 }}
      />

      <div
        ref={ticketRef}
        style={{
          position: "absolute",
          left: 477,
          top: 305,
          width: 966,
          height: 470,
          opacity: 0,
          zIndex: 10,
          filter: "drop-shadow(0 20px 50px rgba(0,0,0,0.85))",
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 966 470" className="w-full h-full overflow-visible">
          <defs>
            <mask id="endgame-tmask">
              <rect width="966" height="470" fill="white" />
              <circle cx="0" cy="0" r="45" fill="black" />
              <circle cx="966" cy="0" r="45" fill="black" />
              <circle cx="0" cy="470" r="45" fill="black" />
              <circle cx="966" cy="470" r="45" fill="black" />
              {[98, 142, 186, 235, 284, 328, 372].map((y) => (
                <g key={y}>
                  <circle cx="0" cy={y} r="18" fill="black" />
                  <circle cx="966" cy={y} r="18" fill="black" />
                </g>
              ))}
            </mask>
            <clipPath id="endgame-text-wipe">
              <rect ref={wipeRectRef} x="0" y="0" width="0" height="330" />
            </clipPath>
          </defs>
          <rect width="966" height="470" rx="16" fill="#FFFFFF" mask="url(#endgame-tmask)" />
          <rect x="80" y="44" width="806" height="382" rx="30" fill="none" stroke="#160020" strokeWidth="8" />
          <line x1="145" y1="44" x2="145" y2="426" stroke="#160020" strokeWidth="8" />
          <line x1="821" y1="44" x2="821" y2="426" stroke="#160020" strokeWidth="8" />
          <g
            ref={starGroupRef}
            transform="translate(483, 410) rotate(-2880)"
            style={{ overflow: "visible", filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.35))" }}
          >
            <polygon
              points="0,-55 14,-15 55,-14 22,10 35,50 0,25 -35,50 -22,10 -55,-14 -14,-15"
              fill={accentColor}
              stroke="#dfa86a"
              strokeWidth="2.5"
            />
          </g>
        </svg>

        <div
          style={{
            position: "absolute",
            left: 145,
            top: 50,
            width: 676,
            height: 330,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            fontFamily: '"Barlow Semi Condensed", sans-serif',
            color: "#5B215C",
            textTransform: "uppercase",
            clipPath: "url(#endgame-text-wipe)",
          }}
        >
          <div style={{ fontSize: 64, lineHeight: 1.05, fontWeight: 500, letterSpacing: "0.01em" }}>
            {renderOutcomeLine(card.line1)}
          </div>
          <div style={{ fontSize: 78, lineHeight: 0.98, fontWeight: 800, letterSpacing: "0.012em", marginTop: 8 }}>
            {renderOutcomeLine(card.line2)}
          </div>
        </div>
      </div>
    </>
  );
}
