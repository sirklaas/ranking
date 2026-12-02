export interface LocalSyncPayload {
  sessionId: string;
  ts: number;
  cueVersion?: number;
  patch: Record<string, any>;
}

export interface LocalMediaAlert {
  sessionId?: string;
  fase?: string;
  src: string;
  kind: 'load-error' | 'autoplay-blocked' | 'recovered';
  message: string;
  ts: number;
}

const CHANNEL_NAME = 'ranking_local_sync';
const STORAGE_KEY = 'ranking_local_session_sync';
const ALERT_CHANNEL_NAME = 'ranking_local_media_alert';
const ALERT_STORAGE_KEY = 'ranking_local_media_alert_sync';

/**
 * Broadcasts an optimistic state patch from Presenter to Display in 0 ms
 * over local BroadcastChannel and localStorage on the same MacBook.
 */
export function broadcastSessionPatch(
  sessionId: string,
  patch: Record<string, any>,
  cueVersion?: number
): void {
  if (typeof window === 'undefined') return;

  const resolvedVersion =
    typeof cueVersion === 'number'
      ? cueVersion
      : typeof patch?._cueVersion === 'number'
      ? patch._cueVersion
      : undefined;

  const payload: LocalSyncPayload = {
    sessionId,
    ts: Date.now(),
    ...(resolvedVersion !== undefined ? { cueVersion: resolvedVersion } : {}),
    patch,
  };

  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    }
  } catch (err) {
    console.warn('[localDisplaySync] BroadcastChannel postMessage failed:', err);
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('[localDisplaySync] localStorage write failed:', err);
  }
}

/**
 * Subscribes to local Presenter broadcasts on Display.
 */
export function subscribeToLocalSessionSync(
  callback: (payload: LocalSyncPayload) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;

  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<LocalSyncPayload>) => {
        if (event.data && event.data.sessionId && event.data.patch) {
          callback(event.data);
        }
      };
    }
  } catch (err) {
    console.warn('[localDisplaySync] BroadcastChannel subscribe failed:', err);
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      try {
        const payload: LocalSyncPayload = JSON.parse(event.newValue);
        if (payload && payload.sessionId && payload.patch) {
          callback(payload);
        }
      } catch (err) {
        console.warn('[localDisplaySync] Error parsing storage event payload:', err);
      }
    }
  };

  window.addEventListener('storage', handleStorage);

  return () => {
    if (channel) {
      channel.close();
    }
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Broadcasts Display playback errors / recovery to Presenter immediately so the operator never misses a broken clip.
 */
export function broadcastMediaAlert(alert: Omit<LocalMediaAlert, 'ts'>): void {
  if (typeof window === 'undefined') return;
  const payload: LocalMediaAlert = { ...alert, ts: Date.now() };
  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(ALERT_CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {}
  try {
    window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

export function subscribeToMediaAlerts(callback: (alert: LocalMediaAlert) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(ALERT_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<LocalMediaAlert>) => {
        if (event.data && event.data.kind) callback(event.data);
      };
    }
  } catch {}

  const handleStorage = (event: StorageEvent) => {
    if (event.key === ALERT_STORAGE_KEY && event.newValue) {
      try {
        const parsed: LocalMediaAlert = JSON.parse(event.newValue);
        if (parsed && parsed.kind) callback(parsed);
      } catch {}
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    if (channel) channel.close();
    window.removeEventListener('storage', handleStorage);
  };
}
