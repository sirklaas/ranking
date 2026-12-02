import { getServerPocketBase } from '@/lib/pbServer';
import { invalidateSessionCache } from '@/lib/sessionCache.mjs';
import {
  createEmptyEndgameSession as coreCreateEmpty,
  normalizeEndgameState as coreNormalize,
  applyRankingCardMunten as coreApplyMunten,
  buildSlimEndgamePayload as coreBuildSlim,
  getEndgameMapStore,
  readEndgameTmpSession,
  writeEndgameTmpSession,
  clearEndgameTmpSession,
} from '@/lib/endgameCore.mjs';

export type EndgameStage =
  | 'trailer'
  | 'idle'
  | 'card_selected'
  | 'team_assigned'
  | 'revealed'
  | 'calculated'
  | 'finale';

export interface EndgameSessionState {
  stage: EndgameStage;
  activeCardId: string;
  activeTeamNumber: number;
  assignments: Record<number, string>;
  revealed: number[];
  calculated: number[];
  usedCards: string[];
  calculatedCards: string[];
  muntenEnabled: boolean;
  scores: Record<number, number>;
  prevScores: Record<number, number>;
  updatedAt: number;
}

export interface EndgamePersistenceStatus {
  persisted: boolean;
  lastPersistedAt: number | null;
  lastPersistError: string | null;
  attempts: number;
}

const sessionByShow = getEndgameMapStore() as Map<string, EndgameSessionState>;
const hydrateInFlight = new Map<string, Promise<EndgameSessionState>>();
const persistQueue = new Map<string, Promise<void>>();
const persistenceStatusByShow = new Map<string, EndgamePersistenceStatus>();

export function getEndgamePersistenceStatus(sessionId: string): EndgamePersistenceStatus {
  return (
    persistenceStatusByShow.get(sessionId) || {
      persisted: true,
      lastPersistedAt: null,
      lastPersistError: null,
      attempts: 0,
    }
  );
}

export function createEmptyEndgameSession(stage: EndgameStage = 'trailer'): EndgameSessionState {
  return coreCreateEmpty(stage) as EndgameSessionState;
}

export function normalizeEndgameState(raw: unknown): EndgameSessionState | null {
  return coreNormalize(raw) as EndgameSessionState | null;
}

export function applyRankingCardMunten(
  currentScores: Record<number, number>,
  targetTeam: number,
  line1: string,
  line2: string,
  nrTeams: number
): Record<number, number> {
  return coreApplyMunten(currentScores, targetTeam, line1, line2, nrTeams) as Record<number, number>;
}

export { coreBuildSlim as buildSlimEndgamePayload };

function persistToPocketBase(sessionId: string, snapshot: EndgameSessionState): Promise<void> {
  if (!sessionId) return Promise.resolve();
  const prev = persistQueue.get(sessionId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const delays = [0, 1000, 3000];
      let lastError: string | null = null;
      for (let i = 0; i < delays.length; i += 1) {
        if (delays[i] > 0) {
          await new Promise((resolve) => setTimeout(resolve, delays[i]));
        }
        try {
          const pb = await getServerPocketBase();
          await pb.collection('ranking').update(
            sessionId,
            { endgame_state: snapshot },
            { $autoCancel: false }
          );
          invalidateSessionCache(sessionId);
          persistenceStatusByShow.set(sessionId, {
            persisted: true,
            lastPersistedAt: Date.now(),
            lastPersistError: null,
            attempts: i + 1,
          });
          return;
        } catch (err: unknown) {
          lastError = err instanceof Error ? err.message : String(err);
          console.warn(`[endgameSession] PB persist attempt ${i + 1}/${delays.length} failed for ${sessionId}:`, lastError);
          persistenceStatusByShow.set(sessionId, {
            persisted: false,
            lastPersistedAt: persistenceStatusByShow.get(sessionId)?.lastPersistedAt ?? null,
            lastPersistError: lastError,
            attempts: i + 1,
          });
        }
      }
      console.error(`[endgameSession] Exhausted PB retries for ${sessionId}; state held in RAM/tmp only:`, lastError);
    });
  persistQueue.set(sessionId, next);
  next.finally(() => {
    if (persistQueue.get(sessionId) === next) persistQueue.delete(sessionId);
  });
  return next;
}

export function saveEndgameSession(sessionId: string, s: EndgameSessionState): EndgameSessionState {
  const stamped = writeEndgameTmpSession(sessionId, s) as EndgameSessionState;
  void persistToPocketBase(sessionId, JSON.parse(JSON.stringify(stamped)) as EndgameSessionState);
  return stamped;
}

export async function saveEndgameSessionDurable(
  sessionId: string,
  s: EndgameSessionState,
  waitMs = 2500
): Promise<{ session: EndgameSessionState; persistence: EndgamePersistenceStatus }> {
  const stamped = writeEndgameTmpSession(sessionId, s) as EndgameSessionState;
  const p = persistToPocketBase(sessionId, JSON.parse(JSON.stringify(stamped)) as EndgameSessionState);
  await Promise.race([p, new Promise((resolve) => setTimeout(resolve, waitMs))]);
  return { session: stamped, persistence: getEndgamePersistenceStatus(sessionId) };
}

export function resetEndgameSession(sessionId: string, stage: EndgameStage = 'idle'): EndgameSessionState {
  const fresh = clearEndgameTmpSession(sessionId, stage) as EndgameSessionState;
  void persistToPocketBase(sessionId, fresh);
  return fresh;
}

export function syncEndgameSessionFromRecord(
  sessionId: string,
  rawEndgameState: unknown
): EndgameSessionState | null {
  if (!sessionId) return null;
  const normalized = normalizeEndgameState(rawEndgameState);
  if (!normalized) return null;
  return writeEndgameTmpSession(sessionId, normalized) as EndgameSessionState;
}

export function getEndgameSessionSync(sessionId: string): EndgameSessionState {
  return readEndgameTmpSession(sessionId) as EndgameSessionState;
}

export async function loadEndgameSession(sessionId: string): Promise<EndgameSessionState> {
  const cached = sessionByShow.get(sessionId);
  if (cached) return cached;
  if (!sessionId) return createEmptyEndgameSession('trailer');

  let pending = hydrateInFlight.get(sessionId);
  if (!pending) {
    pending = (async () => {
      try {
        const pb = await getServerPocketBase();
        const record = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
        const restored = normalizeEndgameState(record?.endgame_state);
        if (restored) {
          return writeEndgameTmpSession(sessionId, restored) as EndgameSessionState;
        }
      } catch {}
      return getEndgameSessionSync(sessionId);
    })().finally(() => {
      hydrateInFlight.delete(sessionId);
    });
    hydrateInFlight.set(sessionId, pending);
  }
  return pending;
}
