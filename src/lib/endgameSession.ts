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

const sessionByShow = getEndgameMapStore() as Map<string, EndgameSessionState>;
const hydrateInFlight = new Map<string, Promise<EndgameSessionState>>();
const persistQueue = new Map<string, Promise<void>>();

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

function persistToPocketBase(sessionId: string, snapshot: EndgameSessionState) {
  if (!sessionId) return;
  const prev = persistQueue.get(sessionId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      try {
        const pb = await getServerPocketBase();
        await pb.collection('ranking').update(
          sessionId,
          { endgame_state: snapshot },
          { $autoCancel: false }
        );
        invalidateSessionCache(sessionId);
      } catch {
        // Best-effort DB persistence; RAM + /tmp file stay authoritative locally
      }
    });
  persistQueue.set(sessionId, next);
  next.finally(() => {
    if (persistQueue.get(sessionId) === next) persistQueue.delete(sessionId);
  });
}

export function saveEndgameSession(sessionId: string, s: EndgameSessionState): EndgameSessionState {
  const stamped = writeEndgameTmpSession(sessionId, s) as EndgameSessionState;
  persistToPocketBase(sessionId, JSON.parse(JSON.stringify(stamped)) as EndgameSessionState);
  return stamped;
}

export function resetEndgameSession(sessionId: string, stage: EndgameStage = 'idle'): EndgameSessionState {
  const fresh = clearEndgameTmpSession(sessionId, stage) as EndgameSessionState;
  persistToPocketBase(sessionId, fresh);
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
