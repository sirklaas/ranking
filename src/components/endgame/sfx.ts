// Endgame reveal sound effects (Web Audio) routed through MacBook Local Media Helper.
import { resolveDisplayMedia } from "@/lib/displayMedia";

export type SfxName = "glass" | "impact" | "star" | "chime" | "track" | "lawineboys";

const FILES: Record<SfxName, string> = {
  glass: "/endgame/sfx/glass_shatter.mp3",
  impact: "/endgame/sfx/sub_bass_impact.mp3",
  star: "/endgame/sfx/star_buildup.mp3",
  chime: "/endgame/sfx/sparkle_chime.mp3",
  track: "/endgame/endcard_audio.mp3",
  lawineboys: "/endgame/Lawineboys.m4a",
};

let ctx: AudioContext | null = null;
const buffers: Partial<Record<SfxName, AudioBuffer>> = {};
let loading: Promise<void> | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const unlock = () => {
      void ctx?.resume().catch(() => {});
      if (ctx?.state === "running") {
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
      }
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
  }
  return ctx;
}

export function preloadEndgameSfx(): Promise<void> {
  if (loading) return loading;
  const c = getCtx();
  if (!c) return Promise.resolve();
  loading = Promise.all(
    (Object.keys(FILES) as SfxName[]).map(async (name) => {
      try {
        const res = await fetch(resolveDisplayMedia(FILES[name]));
        if (!res.ok) return;
        const data = await res.arrayBuffer();
        buffers[name] = await c.decodeAudioData(data);
      } catch {
        // Missing file or decode error: stay silent rather than throwing
      }
    })
  ).then(() => undefined);
  return loading;
}

export function playEndgameSfx(
  name: SfxName,
  volume: number,
  delaySec = 0,
  offsetSec = 0
): () => void {
  const c = getCtx();
  if (!c) return () => {};
  let src: AudioBufferSourceNode | null = null;
  let cancelled = false;
  const start = () => {
    if (cancelled) return;
    const buf = buffers[name];
    if (!buf) return;
    try {
      if (c.state === "suspended") void c.resume().catch(() => {});
      src = c.createBufferSource();
      src.buffer = buf;
      const gain = c.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(c.destination);
      src.start(c.currentTime + Math.max(0, delaySec), offsetSec);
    } catch {}
  };
  void preloadEndgameSfx().then(start);
  return () => {
    cancelled = true;
    try {
      src?.stop();
    } catch {}
  };
}

export function playEndgameRevealSuite(): () => void {
  const cancels = [
    playEndgameSfx("track", 1, 0, 3.2),
    playEndgameSfx("glass", 1, 0),
    playEndgameSfx("impact", 0.85, 0),
    playEndgameSfx("star", 0.9, 0.6),
    playEndgameSfx("chime", 0.85, 3.8),
  ];
  return () => cancels.forEach((fn) => fn());
}
