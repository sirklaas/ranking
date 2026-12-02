import { isJefRehearsal } from '../show/rehearsal.mjs';

const CACHE_SYMBOL = Symbol.for('ranking.sessionStateCache');

function getStore() {
  if (!globalThis[CACHE_SYMBOL]) {
    globalThis[CACHE_SYMBOL] = { entries: new Map(), latest: null };
  }
  return globalThis[CACHE_SYMBOL];
}

/** A cached session must never satisfy a request for a different session. */
export function sessionCacheMatches(entry, requestedId) {
  return Boolean(
    entry &&
      requestedId &&
      (entry.id === requestedId ||
        (requestedId === 'latest' && entry.isLatest && !isJefRehearsal(entry.data)))
  );
}

export function getCachedSession(requestedId, ttlMs = 1500, allowStale = false) {
  if (!requestedId) return null;
  const store = getStore();
  const candidate = requestedId === 'latest' ? store.latest : store.entries.get(requestedId);
  if (!candidate || !sessionCacheMatches(candidate, requestedId)) return null;
  const age = Date.now() - candidate.ts;
  if (!allowStale && age >= ttlMs) return null;
  return candidate;
}

export function setCachedSession(id, data, { isLatest = false } = {}) {
  if (!id || !data) return null;
  const store = getStore();
  const entry = {
    id,
    data,
    ts: Date.now(),
    isLatest: Boolean(isLatest && !isJefRehearsal(data)),
  };
  store.entries.set(id, entry);
  if (entry.isLatest || (store.latest && store.latest.id === id && !isJefRehearsal(data))) {
    store.latest = { ...entry, isLatest: true };
  }
  return entry;
}

export function invalidateSessionCache(sessionId) {
  const store = getStore();
  if (!sessionId) {
    store.entries.clear();
    store.latest = null;
    return;
  }
  store.entries.delete(sessionId);
  if (store.latest && store.latest.id === sessionId) {
    store.latest = null;
  }
}
