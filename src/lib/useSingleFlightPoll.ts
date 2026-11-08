'use client';

import { useEffect, useRef } from 'react';

export interface SingleFlightPollOptions {
  timeoutMs?: number;
  enabled?: boolean;
  jitterMs?: number;
}

/**
 * Robust single-flight polling hook that never stacks overlapping requests,
 * includes an AbortController with generous timeout protection (default 8s),
 * and optional jitter to distribute load across mobile players.
 */
export function useSingleFlightPoll(
  pollFn: (signal: AbortSignal) => Promise<void>,
  intervalMs: number,
  options: SingleFlightPollOptions = {}
): void {
  const { timeoutMs = 8000, enabled = true, jitterMs = 0 } = options;
  const inFlightRef = useRef(false);
  const activeControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let isMounted = true;
    let timerId: NodeJS.Timeout | null = null;

    const executePoll = async () => {
      if (!isMounted || inFlightRef.current) return;

      inFlightRef.current = true;
      const controller = new AbortController();
      activeControllerRef.current = controller;

      const timeoutId = setTimeout(() => {
        controller.abort();
      }, timeoutMs);

      try {
        await pollFn(controller.signal);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('[useSingleFlightPoll] poll error:', err);
        }
      } finally {
        clearTimeout(timeoutId);
        inFlightRef.current = false;
        activeControllerRef.current = null;

        if (isMounted) {
          const jitter = jitterMs > 0 ? Math.random() * jitterMs : 0;
          timerId = setTimeout(executePoll, intervalMs + jitter);
        }
      }
    };

    // Initial immediate trigger
    executePoll();

    return () => {
      isMounted = false;
      if (timerId) clearTimeout(timerId);
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [pollFn, intervalMs, enabled, timeoutMs, jitterMs]);
}
