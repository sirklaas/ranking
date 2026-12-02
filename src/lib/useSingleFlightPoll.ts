'use client';

import { useEffect, useRef } from 'react';

export interface SingleFlightPollOptions {
  timeoutMs?: number;
  enabled?: boolean;
  jitterMs?: number;
  pauseWhenHidden?: boolean;
}

/**
 * Robust single-flight polling hook that never stacks overlapping requests,
 * supports dynamic backoff intervals (e.g. standby/trailer slides vs active voting),
 * pauses when the phone screen is locked/hidden, and immediately refreshes on wake.
 */
export function useSingleFlightPoll(
  pollFn: (signal: AbortSignal) => Promise<void>,
  intervalMs: number | (() => number),
  options: SingleFlightPollOptions = {}
): void {
  const { timeoutMs = 8000, enabled = true, jitterMs = 0, pauseWhenHidden = false } = options;
  const inFlightRef = useRef(false);
  const activeControllerRef = useRef<AbortController | null>(null);
  const pollFnRef = useRef(pollFn);
  const intervalRef = useRef(intervalMs);
  pollFnRef.current = pollFn;
  intervalRef.current = intervalMs;

  useEffect(() => {
    if (!enabled) return;

    let isMounted = true;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const resolveDelay = () => {
      const base =
        typeof intervalRef.current === 'function' ? intervalRef.current() : intervalRef.current;
      const jitter = jitterMs > 0 ? Math.random() * jitterMs : 0;
      return Math.max(250, base + jitter);
    };

    const scheduleNext = () => {
      if (!isMounted) return;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(executePoll, resolveDelay());
    };

    const executePoll = async () => {
      if (!isMounted || inFlightRef.current) return;
      if (pauseWhenHidden && typeof document !== 'undefined' && document.hidden) {
        scheduleNext();
        return;
      }

      inFlightRef.current = true;
      const controller = new AbortController();
      activeControllerRef.current = controller;

      const timeoutId = setTimeout(() => {
        controller.abort();
      }, timeoutMs);

      try {
        await pollFnRef.current(controller.signal);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          console.warn('[useSingleFlightPoll] poll error:', err);
        }
      } finally {
        clearTimeout(timeoutId);
        inFlightRef.current = false;
        activeControllerRef.current = null;
        scheduleNext();
      }
    };

    const handleVisibility = () => {
      if (pauseWhenHidden && typeof document !== 'undefined' && !document.hidden) {
        if (timerId) clearTimeout(timerId);
        void executePoll();
      }
    };

    if (pauseWhenHidden && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    void executePoll();

    return () => {
      isMounted = false;
      if (timerId) clearTimeout(timerId);
      if (pauseWhenHidden && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [enabled, timeoutMs, jitterMs, pauseWhenHidden]);
}
