/**
 * Ordered, durable cue synchronization & monotonic revision reconciliation for RankingNW.
 * Shared across browser clients (Presenter, Display, Phone) and Node unit tests.
 */

const CUE_QUEUE_PREFIX = 'ranking_cue_queue_v1_';
const CUE_VERSION_PREFIX = 'ranking_cue_ver_v1_';

export function parseHeadingsObject(rawHeadings) {
  if (!rawHeadings) return {};
  if (typeof rawHeadings === 'object' && !Array.isArray(rawHeadings)) {
    return { ...rawHeadings };
  }
  if (typeof rawHeadings === 'string') {
    try {
      const parsed = JSON.parse(rawHeadings);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {}
  }
  return {};
}

export function extractCueVersion(sessionOrPatch) {
  if (!sessionOrPatch || typeof sessionOrPatch !== 'object') return 0;
  if (typeof sessionOrPatch.cueVersion === 'number' && Number.isFinite(sessionOrPatch.cueVersion)) {
    return sessionOrPatch.cueVersion;
  }
  if (typeof sessionOrPatch._cueVersion === 'number' && Number.isFinite(sessionOrPatch._cueVersion)) {
    return sessionOrPatch._cueVersion;
  }
  const headings = parseHeadingsObject(sessionOrPatch.headings);
  if (typeof headings._cueVersion === 'number' && Number.isFinite(headings._cueVersion)) {
    return headings._cueVersion;
  }
  return 0;
}

export function stampHeadingsWithCueVersion(rawHeadings, cueVersion, cueTs = Date.now()) {
  const obj = parseHeadingsObject(rawHeadings);
  obj._cueVersion = cueVersion;
  obj._cueTs = cueTs;
  return JSON.stringify(obj);
}

/**
 * Allocates the next strictly monotonic cueVersion for a session on Presenter.
 */
export function nextSessionCueVersion(sessionId, knownServerVersion = 0, storage = defaultStorage()) {
  const key = `${CUE_VERSION_PREFIX}${sessionId}`;
  let stored = 0;
  if (storage) {
    try {
      stored = Number(storage.getItem(key)) || 0;
    } catch {}
  }
  const next = Math.max(stored, Number(knownServerVersion) || 0) + 1;
  if (storage) {
    try {
      storage.setItem(key, String(next));
    } catch {}
  }
  return next;
}

export function syncStoredCueVersion(sessionId, serverVersion, storage = defaultStorage()) {
  if (!sessionId || !serverVersion || !storage) return;
  const key = `${CUE_VERSION_PREFIX}${sessionId}`;
  try {
    const current = Number(storage.getItem(key)) || 0;
    if (serverVersion > current) {
      storage.setItem(key, String(serverVersion));
    }
  } catch {}
}

/**
 * Reconciles an incoming polled server session against Display's current state and local cueVersion.
 * Eliminates the fragile 4-second rollback window: Display NEVER reverts phase/module fields to a lower cueVersion.
 */
export function reconcileDisplaySession(
  currentSession,
  incomingSession,
  localCueVersion = 0,
  { stale = false } = {}
) {
  if (!incomingSession) {
    return { session: currentSession, acceptedCueVersion: localCueVersion, protectedLocal: false };
  }
  if (!currentSession) {
    const v = Math.max(localCueVersion, extractCueVersion(incomingSession));
    return { session: incomingSession, acceptedCueVersion: v, protectedLocal: false };
  }

  // Different session ID (e.g. operator activated a new show): adopt incoming session and its version
  if (incomingSession.id && currentSession.id && incomingSession.id !== currentSession.id) {
    const v = extractCueVersion(incomingSession);
    return { session: incomingSession, acceptedCueVersion: v, protectedLocal: false };
  }

  const incomingVersion = extractCueVersion(incomingSession);
  const effectiveLocalVersion = Math.max(localCueVersion, extractCueVersion(currentSession));

  // If Display already applied a newer local Presenter cue (or server returned stale cache while local cues exist),
  // protect all Presenter-authored cue fields while still allowing same-fase live player joins/leader tallies!
  if (
    (effectiveLocalVersion > 0 && incomingVersion < effectiveLocalVersion) ||
    (stale && effectiveLocalVersion > incomingVersion)
  ) {
    const sameFase = incomingSession.current_fase === currentSession.current_fase;
    const merged = {
      ...incomingSession,
      current_fase: currentSession.current_fase,
      headings: currentSession.headings,
      // Keep live votes inside module states only if the server is already on the same fase AND not stale;
      // otherwise preserve Display's local cue state so results/phases never roll back!
      top3_state: sameFase && !stale && incomingVersion === effectiveLocalVersion
        ? incomingSession.top3_state
        : currentSession.top3_state,
      top10_state: sameFase && !stale && incomingVersion === effectiveLocalVersion
        ? incomingSession.top10_state
        : currentSession.top10_state,
      krakende_state: sameFase && !stale && incomingVersion === effectiveLocalVersion
        ? incomingSession.krakende_state
        : currentSession.krakende_state,
      endgame_state: currentSession.endgame_state,
      joined_players: sameFase ? incomingSession.joined_players : currentSession.joined_players,
      teamleaders: sameFase ? incomingSession.teamleaders : currentSession.teamleaders,
    };
    return {
      session: merged,
      acceptedCueVersion: effectiveLocalVersion,
      protectedLocal: true,
    };
  }

  return {
    session: { ...currentSession, ...incomingSession },
    acceptedCueVersion: Math.max(effectiveLocalVersion, incomingVersion),
    protectedLocal: false,
  };
}

function defaultStorage() {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Coalesces unsent tail items in the durable queue so rapid phase changes during an internet outage
 * converge cleanly in order without reopening closed votes or replaying stale intermediate slides.
 * Note: index 0 is never mutated while `inFlight === true`.
 */
export function coalescePendingCues(items, incoming, inFlight = false) {
  const startIdx = inFlight && items.length > 0 ? 1 : 0;
  const head = items.slice(0, startIdx);
  const tail = items.slice(startIdx);

  // Never coalesce explicit reset actions away; merge reset flags forward if a newer fase follows
  if (incoming.action && incoming.action !== 'cue_patch') {
    return [...head, ...tail, incoming];
  }

  const incomingData = { ...(incoming.data || {}) };
  const isFullFaseTransition = typeof incomingData.current_fase === 'string';

  if (isFullFaseTransition && tail.length > 0) {
    // Preserve sticky fields (like priority=1, showname, or 01/01 reset of joined_players/teamleaders) from superseded cues
    const preservedData = {};
    for (const prev of tail) {
      if (prev.action && prev.action !== 'cue_patch') continue;
      const d = prev.data || {};
      if (d.priority !== undefined) preservedData.priority = d.priority;
      if (Array.isArray(d.joined_players) && d.joined_players.length === 0) {
        preservedData.joined_players = [];
      }
      if (d.teamleaders && Object.keys(d.teamleaders).length === 0) {
        preservedData.teamleaders = {};
      }
      if (d.headings !== undefined && incomingData.headings === undefined) {
        preservedData.headings = d.headings;
      }
    }
    const keptSpecialActions = tail.filter((prev) => prev.action && prev.action !== 'cue_patch');
    return [
      ...head,
      ...keptSpecialActions,
      {
        ...incoming,
        data: { ...preservedData, ...incomingData },
      },
    ];
  }

  // Same fase module-state update (e.g. voting -> results on the same Top 3 / Top 10 question):
  // supersede older unsent update for the exact same state field so an old 'voting' state can never replay after 'results'!
  const dataKeys = Object.keys(incomingData);
  if (dataKeys.length === 1 && ['top3_state', 'top10_state', 'krakende_state', 'endgame_state'].includes(dataKeys[0])) {
    const field = dataKeys[0];
    const filteredTail = tail.filter((prev) => {
      if (prev.action && prev.action !== 'cue_patch') return true;
      const prevKeys = Object.keys(prev.data || {});
      return !(prevKeys.length === 1 && prevKeys[0] === field);
    });
    return [...head, ...filteredTail, incoming];
  }

  return [...head, ...tail, incoming];
}

/**
 * Durable per-session Presenter cue queue persisted in localStorage.
 * Retries strictly in order with exponential backoff and survives page reloads.
 */
export class DurableCueQueue {
  /**
   * @param {{
   *   sessionId?: string,
   *   send?: (cue: any) => Promise<any>,
   *   storage?: Storage | null,
   *   onStatusChange?: (status: { pendingCount: number, syncing: boolean, lastError: string | null, lastAckedVersion: number }) => void,
   *   baseRetryMs?: number,
   * }} [options]
   */
  constructor({
    sessionId = '',
    send = async () => {},
    storage = defaultStorage(),
    onStatusChange = undefined,
    baseRetryMs = 900,
  } = {}) {
    this.sessionId = sessionId;
    this.send = send;
    this.storage = storage;
    this.onStatusChange = onStatusChange;
    this.baseRetryMs = baseRetryMs;
    this.storageKey = `${CUE_QUEUE_PREFIX}${sessionId}`;
    this.items = this._load();
    this.inFlight = false;
    this.disposed = false;
    this.retryTimer = null;
    this.retryAttempt = 0;
    this.lastError = null;
    this.lastAckedVersion = 0;
    this._emit();
  }

  _load() {
    if (!this.storage || !this.sessionId) return [];
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _save() {
    if (!this.storage || !this.sessionId) return;
    try {
      if (this.items.length === 0) {
        this.storage.removeItem(this.storageKey);
      } else {
        this.storage.setItem(this.storageKey, JSON.stringify(this.items));
      }
    } catch {}
  }

  _emit() {
    this.onStatusChange?.(this.getStatus());
  }

  getStatus() {
    return {
      sessionId: this.sessionId,
      pendingCount: this.items.length,
      syncing: this.inFlight,
      lastError: this.lastError,
      lastAckedVersion: this.lastAckedVersion,
    };
  }

  enqueue(cue) {
    const normalized = {
      action: 'cue_patch',
      cueTs: Date.now(),
      ...cue,
      sessionId: this.sessionId,
    };
    this.items = coalescePendingCues(this.items, normalized, this.inFlight);
    this._save();
    this._emit();
    void this.flush();
    return normalized;
  }

  _compactIdleItems() {
    if (this.inFlight || this.items.length <= 1) return;
    let compacted = [this.items[0]];
    for (let i = 1; i < this.items.length; i++) {
      compacted = coalescePendingCues(compacted, this.items[i], false);
    }
    this.items = compacted;
  }

  async flush() {
    if (this.disposed || this.inFlight) return this.items.length === 0;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this._compactIdleItems();
    if (this.items.length === 0) {
      this._emit();
      return true;
    }

    this.inFlight = true;
    this._emit();

    try {
      while (!this.disposed && this.items.length > 0) {
        const current = this.items[0];
        try {
          await this.send(current);
          this.items.shift();
          this.retryAttempt = 0;
          this.lastError = null;
          if (typeof current.cueVersion === 'number' && current.cueVersion > this.lastAckedVersion) {
            this.lastAckedVersion = current.cueVersion;
          }
          this._save();
          this._emit();
        } catch (err) {
          this.retryAttempt += 1;
          this.lastError = err instanceof Error ? err.message : String(err);
          this.inFlight = false;
          // Fold failed head cue into any newer cues pressed while it was in-flight!
          this._compactIdleItems();
          this._save();
          this._emit();
          if (!this.disposed && this.baseRetryMs > 0) {
            const delay = Math.min(this.baseRetryMs * Math.pow(1.6, this.retryAttempt - 1), 6000);
            this.retryTimer = setTimeout(() => {
              this.retryTimer = null;
              void this.flush();
            }, delay);
          }
          return false;
        }
      }
      this.inFlight = false;
      this._emit();
      return true;
    } finally {
      this.inFlight = false;
    }
  }

  dispose() {
    this.disposed = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }
}
