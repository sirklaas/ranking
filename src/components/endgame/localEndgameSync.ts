"use client";

import type { EndgameSessionState } from "@/lib/endgameSession";

const CHANNEL_PREFIX = "ranking_endgame_ch_";
const STORAGE_PREFIX = "ranking_endgame_ls_";

export const TEAM_BADGE_COLORS: Record<number, string> = {
  1: "#ffd76a",
  2: "#36d6e8",
  3: "#ff6b9d",
  4: "#82e0aa",
  5: "#f59e0b",
  6: "#a78bfa",
  7: "#fb7185",
  8: "#38bdf8",
  9: "#facc15",
  10: "#34d399",
  11: "#f472b6",
  12: "#60a5fa",
};

/**
 * Session-namespaced 0ms local Presenter -> Display Endgame sync on the MacBook.
 * Replaces the legacy global `ranking_endgame_state` key so two sessions never collide.
 */
export function broadcastEndgameState(sessionId: string, state: EndgameSessionState): void {
  if (typeof window === "undefined" || !sessionId) return;
  const payload = { sessionId, state, ts: Date.now() };
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(`${CHANNEL_PREFIX}${sessionId}`);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {}
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${sessionId}`, JSON.stringify(payload));
  } catch {}
}

export function subscribeEndgameState(
  sessionId: string,
  callback: (state: EndgameSessionState) => void
): () => void {
  if (typeof window === "undefined" || !sessionId) return () => {};
  let ch: BroadcastChannel | null = null;
  const storageKey = `${STORAGE_PREFIX}${sessionId}`;

  try {
    if ("BroadcastChannel" in window) {
      ch = new BroadcastChannel(`${CHANNEL_PREFIX}${sessionId}`);
      ch.onmessage = (e) => {
        if (e.data?.sessionId === sessionId && e.data?.state) {
          callback(e.data.state as EndgameSessionState);
        }
      };
    }
  } catch {}

  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed?.sessionId === sessionId && parsed?.state) {
          callback(parsed.state as EndgameSessionState);
        }
      } catch {}
    }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    if (ch) ch.close();
    window.removeEventListener("storage", onStorage);
  };
}
