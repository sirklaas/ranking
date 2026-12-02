import { getServerPocketBase } from '@/lib/pbServer';
import { invalidateSessionCache, setCachedSession } from '@/lib/sessionCache.mjs';
import { syncEndgameSessionFromRecord } from '@/lib/endgameSession';
import {
  writeSessionSnapshot,
  listSessionSnapshots,
  readSessionSnapshot,
  extractRestorableSessionData,
} from '@/lib/snapshotsCore.mjs';

export interface SnapshotSummary {
  id: string;
  sessionId: string;
  createdAt: string;
  reason: string;
  actor: string;
  summary: {
    showname?: string;
    current_fase?: string;
    joinedCount?: number;
    endgameStage?: string;
  };
}

export async function createSessionSnapshot(
  sessionId: string,
  reason: string,
  actor = 'system',
  existingRecord?: Record<string, unknown>
): Promise<SnapshotSummary> {
  const record =
    existingRecord ||
    ((await (await getServerPocketBase())
      .collection('ranking')
      .getOne(sessionId, { $autoCancel: false })) as unknown as Record<string, unknown>);

  const saved = writeSessionSnapshot(sessionId, record, { reason, actor });
  return {
    id: saved.id,
    sessionId: saved.sessionId,
    createdAt: saved.createdAt,
    reason: saved.reason,
    actor: saved.actor,
    summary: saved.summary,
  };
}

export function getSessionSnapshots(sessionId: string): SnapshotSummary[] {
  return listSessionSnapshots(sessionId) as SnapshotSummary[];
}

export async function restoreSessionSnapshot(
  sessionId: string,
  snapshotId: string,
  actor = 'presenter'
): Promise<{
  restored: Record<string, unknown>;
  backupSnapshotId: string;
  restoredFromId: string;
}> {
  const snapshot = readSessionSnapshot(sessionId, snapshotId);
  if (!snapshot) {
    throw new Error(`Snapshot "${snapshotId}" not found for session "${sessionId}"`);
  }

  const pb = await getServerPocketBase();
  const currentRecord = (await pb
    .collection('ranking')
    .getOne(sessionId, { $autoCancel: false })) as unknown as Record<string, unknown>;

  // Always capture a safety backup before overwriting state
  const backup = writeSessionSnapshot(sessionId, currentRecord, {
    reason: `before_restore_${snapshotId.slice(0, 16)}`,
    actor,
  });

  const restorePayload = extractRestorableSessionData(snapshot.data) as Record<string, unknown>;
  const updated = (await pb
    .collection('ranking')
    .update(sessionId, restorePayload, { $autoCancel: false })) as unknown as Record<string, unknown>;

  if (restorePayload.endgame_state !== undefined) {
    syncEndgameSessionFromRecord(sessionId, restorePayload.endgame_state);
  }
  invalidateSessionCache(sessionId);
  setCachedSession(sessionId, updated, { isLatest: false });

  return {
    restored: updated,
    backupSnapshotId: backup.id,
    restoredFromId: snapshot.id,
  };
}
