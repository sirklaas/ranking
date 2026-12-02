// The show the current screen is running. Pages set it from their session
// (headings._variant); branding components read it to pick the show's look.
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { DEFAULT_SHOW_ID, getShowPack, showIdFromHeadings, type ShowPack } from './packs.ts';

let current = DEFAULT_SHOW_ID;
const listeners = new Set<() => void>();

export function setActiveShowId(id: string) {
  if (id === current) return;
  current = id;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useActiveShowId(): string {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULT_SHOW_ID);
}

export function useActiveShowPack(): ShowPack {
  return getShowPack(useActiveShowId());
}

/** Call at the top of a page with its session headings; returns the show id. */
export function useSyncActiveShow(headings: unknown): string {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;
  const id = showIdFromHeadings(headings, hostname);
  useLayoutEffect(() => {
    setActiveShowId(id);
  }, [id]);
  return id;
}
