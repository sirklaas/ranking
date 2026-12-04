"use client";
import { useEffect, useState } from "react";

export const LOCAL_MEDIA_ORIGIN =
  process.env.NEXT_PUBLIC_LOCAL_MEDIA_ORIGIN || "http://127.0.0.1:4322";

export interface LocalHelperHealth {
  reachable: boolean;
  origin: string;
  version?: string;
  shows?: string[];
  sameOriginLocal: boolean;
  error?: string;
}

const LOCAL_ASSET_PREFIXES = [
  "/shows/",
  "/sfx/",
  "/endgame/",
  "/trailers/",
  "/assets/",
  "/fonts/",
  "/vendor/",
  "/titlecards/",
];

let cachedOrigin: string | null = null;
let cachedHealth: LocalHelperHealth | null = null;
let probePromise: Promise<LocalHelperHealth> | null = null;
const listeners = new Set<(origin: string) => void>();

export function isBrowserOnLocalhost(): boolean {
  if (typeof window === "undefined") return true;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/**
 * Probes the MacBook local media helper (http://127.0.0.1:4322/health).
 * Even when the app itself runs on localhost during dev/rehearsal, this checks whether
 * the dedicated Range-enabled media helper is active; when the app runs on Leaseweb
 * (https://ranking.pinkmilk.eu), Display & Presenter route all heavy show assets to 127.0.0.1:4322.
 */
export async function checkLocalMediaHelper(force = false): Promise<LocalHelperHealth> {
  if (!force && cachedHealth) return cachedHealth;
  if (!force && probePromise) return probePromise;

  probePromise = (async (): Promise<LocalHelperHealth> => {
    const sameOriginLocal = isBrowserOnLocalhost();
    if (typeof window === "undefined") {
      return { reachable: false, origin: "", sameOriginLocal: true };
    }

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 1200);
    try {
      const res = await fetch(`${LOCAL_MEDIA_ORIGIN}/health`, {
        cache: "no-store",
        mode: "cors",
        signal: ctrl.signal,
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        cachedOrigin = LOCAL_MEDIA_ORIGIN;
        cachedHealth = {
          reachable: true,
          origin: LOCAL_MEDIA_ORIGIN,
          version: data?.version,
          shows: Array.isArray(data?.shows) ? data.shows : [],
          sameOriginLocal,
        };
        for (const fn of listeners) fn(cachedOrigin);
        return cachedHealth;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err: unknown) {
      // On localhost Next server, relative URLs already read local public/ files;
      // on Leaseweb origin, missing helper means heavy videos are NOT local!
      cachedOrigin = "";
      cachedHealth = {
        reachable: false,
        origin: "",
        sameOriginLocal,
        error: err instanceof Error ? err.message : "Local media helper unreachable",
      };
      for (const fn of listeners) fn("");
      return cachedHealth;
    } finally {
      window.clearTimeout(timer);
      probePromise = null;
    }
  })();

  return probePromise;
}

export function probeDisplayMediaOrigin(): Promise<string> {
  return checkLocalMediaHelper(false).then((h) => h.origin);
}

/**
 * Triggers the local macOS URL handler (ranking-media://start) if installed,
 * which kickstarts the eu.pinkmilk.ranking-media LaunchAgent.
 */
export function triggerLocalMediaHelperStart(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  try {
    const link = document.createElement("a");
    link.href = "ranking-media://start";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => link.remove(), 250);
  } catch {
    // Ignore if blocked by browser
  }
}

/**
 * Checks whether the MacBook local media helper is running on 127.0.0.1:4322.
 * If not reachable, triggers ranking-media://start and polls briefly for it to come up.
 */
export async function ensureLocalMediaHelper(): Promise<
  LocalHelperHealth & { autoStarted: boolean }
> {
  const initial = await checkLocalMediaHelper(true);
  if (initial.reachable) {
    return { ...initial, autoStarted: false };
  }

  triggerLocalMediaHelperStart();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    await new Promise((r) => window.setTimeout(r, 600));
    const retry = await checkLocalMediaHelper(true);
    if (retry.reachable) {
      return { ...retry, autoStarted: true };
    }
  }

  return { ...(await checkLocalMediaHelper(true)), autoStarted: false };
}

/**
 * Resolves a Display or Presenter media URL through the MacBook local media helper when reachable.
 * Never call this on player phones — phones only load tiny assets from the web origin.
 */
export function resolveDisplayMedia(url: string | null | undefined, originOverride?: string): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url) || url.startsWith("data:") || url.startsWith("blob:")) {
    return url;
  }
  if (!LOCAL_ASSET_PREFIXES.some((prefix) => url.startsWith(prefix))) {
    return url;
  }
  const base = originOverride !== undefined ? originOverride : cachedOrigin || "";
  return base ? `${base}${url}` : url;
}

export function useDisplayMediaOrigin(): string {
  const [origin, setOrigin] = useState<string>(cachedOrigin || "");
  useEffect(() => {
    const onChange = (next: string) => setOrigin(next);
    listeners.add(onChange);
    void checkLocalMediaHelper(false).then((h) => setOrigin(h.origin));
    return () => {
      listeners.delete(onChange);
    };
  }, []);
  return origin;
}
