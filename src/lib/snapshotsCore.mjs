import fs from 'node:fs';
import path from 'node:path';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_SNAPSHOTS_PER_SESSION = 30;

export const SNAPSHOT_FIELDS = [
  'showname',
  'current_fase',
  'nr_teams',
  'nr_players',
  'playernames',
  'headings',
  'joined_players',
  'teamleaders',
  'top3_state',
  'top10_state',
  'krakende_state',
  'endgame_state',
];

export function sanitizeSnapshotSessionId(sessionId) {
  const s = String(sessionId || '').trim();
  if (!SAFE_ID_RE.test(s)) {
    throw new Error('Invalid sessionId for snapshot');
  }
  return s;
}

export function sanitizeSnapshotId(snapshotId) {
  const s = String(snapshotId || '').trim();
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(s) || s.includes('..')) {
    throw new Error('Invalid snapshotId');
  }
  return s;
}

export function resolveSnapshotBaseDir(overrideDir) {
  if (overrideDir) return path.resolve(overrideDir);
  if (process.env.RANKING_SNAPSHOT_DIR) return path.resolve(process.env.RANKING_SNAPSHOT_DIR);
  return path.join(process.cwd(), 'data', 'snapshots');
}

function getSessionDir(sessionId, baseDir) {
  const safeSession = sanitizeSnapshotSessionId(sessionId);
  const root = resolveSnapshotBaseDir(baseDir);
  const dir = path.join(root, safeSession);
  if (!dir.startsWith(root + path.sep) && dir !== root) {
    throw new Error('Snapshot path escaped base directory');
  }
  return dir;
}

export function extractRestorableSessionData(record) {
  const data = {};
  for (const field of SNAPSHOT_FIELDS) {
    if (record && Object.prototype.hasOwnProperty.call(record, field) && record[field] !== undefined) {
      data[field] = record[field];
    }
  }
  return data;
}

export function writeSessionSnapshot(sessionId, record, options = {}) {
  const safeSession = sanitizeSnapshotSessionId(sessionId);
  const dir = getSessionDir(safeSession, options.baseDir);
  fs.mkdirSync(dir, { recursive: true });

  const now = options.now ?? Date.now();
  const reasonSlug = String(options.reason || 'manual')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'manual';

  const rand = Math.random().toString(36).slice(2, 6);
  const snapshotId = `${now}-${reasonSlug}-${rand}`;
  const data = extractRestorableSessionData(record);

  const joined = Array.isArray(data.joined_players) ? data.joined_players.length : 0;
  const endgameStage =
    data.endgame_state && typeof data.endgame_state === 'object'
      ? String(data.endgame_state.stage || '')
      : '';

  const payload = {
    id: snapshotId,
    sessionId: safeSession,
    createdAt: new Date(now).toISOString(),
    createdAtMs: now,
    reason: String(options.reason || 'manual'),
    actor: String(options.actor || 'system'),
    summary: {
      showname: String(data.showname || ''),
      current_fase: String(data.current_fase || ''),
      joinedCount: joined,
      endgameStage,
    },
    data,
  };

  const filePath = path.join(dir, `${snapshotId}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);

  // Prune oldest beyond MAX_SNAPSHOTS_PER_SESSION
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const maxKeep = options.maxSnapshots ?? MAX_SNAPSHOTS_PER_SESSION;
  while (files.length > maxKeep) {
    const oldest = files.shift();
    if (oldest) {
      try {
        fs.unlinkSync(path.join(dir, oldest));
      } catch {}
    }
  }

  return payload;
}

export function listSessionSnapshots(sessionId, options = {}) {
  const safeSession = sanitizeSnapshotSessionId(sessionId);
  const dir = getSessionDir(safeSession, options.baseDir);
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();

  const items = [];
  for (const file of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      if (parsed && parsed.sessionId === safeSession) {
        items.push({
          id: parsed.id,
          sessionId: parsed.sessionId,
          createdAt: parsed.createdAt,
          reason: parsed.reason,
          actor: parsed.actor,
          summary: parsed.summary || {},
        });
      }
    } catch {}
  }
  return items;
}

export function readSessionSnapshot(sessionId, snapshotId, options = {}) {
  const safeSession = sanitizeSnapshotSessionId(sessionId);
  const safeSnap = sanitizeSnapshotId(snapshotId);
  const dir = getSessionDir(safeSession, options.baseDir);
  const filePath = path.join(dir, `${safeSnap}.json`);
  if (!filePath.startsWith(dir + path.sep)) {
    throw new Error('Snapshot path escaped session directory');
  }
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!parsed || parsed.sessionId !== safeSession) {
    throw new Error('Snapshot session mismatch');
  }
  return parsed;
}
