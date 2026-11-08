export interface LocalSyncPayload {
  sessionId: string;
  ts: number;
  patch: Record<string, any>;
}

const CHANNEL_NAME = 'ranking_local_sync';
const STORAGE_KEY = 'ranking_local_session_sync';

/**
 * Broadcasts an optimistic state patch from Presenter to Display in 0 ms
 * over local BroadcastChannel and localStorage on the same MacBook.
 */
export function broadcastSessionPatch(sessionId: string, patch: Record<string, any>): void {
  if (typeof window === 'undefined') return;

  const payload: LocalSyncPayload = {
    sessionId,
    ts: Date.now(),
    patch,
  };

  // 1. BroadcastChannel (active tabs)
  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    }
  } catch (err) {
    console.warn('[localDisplaySync] BroadcastChannel postMessage failed:', err);
  }

  // 2. localStorage fallback & cross-window storage event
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

  // Handle BroadcastChannel messages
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

  // Handle localStorage storage event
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
