export function parseHeadingsObj(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isDiyJoinMode(session) {
  if (!session || typeof session !== 'object') return false;
  const headings = parseHeadingsObj(session.headings);
  if (headings._joinMode === 'diy') return true;
  if (headings._joinMode === 'roster') return false;
  // Auto-enable DIY when no roster names are pre-loaded
  const rawNames = typeof session.playernames === 'string' ? session.playernames.trim() : '';
  return rawNames.length === 0;
}

export function normalizePlayerDisplayName(raw) {
  const cleaned = String(raw || '')
    .replace(/,/g, ' ')
    .replace(/^\d+[\s_-]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function parseRosterEntries(playernamesRaw) {
  const raw = String(playernamesRaw || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = entry.match(/^(\d+)[\s_-]+(.+)$/);
      if (m) {
        return { teamNumber: Number(m[1]), name: m[2].trim(), raw: entry };
      }
      return { teamNumber: 0, name: entry, raw: entry };
    });
}

/**
 * @param {{ existingPlayernames?: string; existingJoined?: string[]; nrTeams?: number; rawName?: string; preferredTeam?: number; allowExisting?: boolean }} opts
 */
export function registerDiyPlayer({
  existingPlayernames = '',
  existingJoined = /** @type {string[]} */ ([]),
  nrTeams = 4,
  rawName = '',
  preferredTeam = 0,
  allowExisting = false,
}) {
  const cleanName = normalizePlayerDisplayName(rawName);
  if (!cleanName || cleanName.length < 2) {
    return { status: 'invalid', error: 'Vul minstens 2 letters in voor je naam.' };
  }

  const teamCount = Math.max(1, Math.min(20, Number(nrTeams) || 4));
  const entries = parseRosterEntries(existingPlayernames);
  const joinedList = Array.isArray(existingJoined) ? [...existingJoined] : [];

  const lowerTarget = cleanName.toLowerCase();
  const existing = entries.find((e) => e.name.toLowerCase() === lowerTarget);

  if (existing) {
    if (!allowExisting) {
      return {
        status: 'duplicate',
        existingName: existing.name,
        existingTeam: existing.teamNumber || 1,
      };
    }
    if (!joinedList.some((j) => String(j).trim().toLowerCase() === lowerTarget)) {
      joinedList.push(existing.name);
    }
    return {
      status: 'existing',
      teamNumber: existing.teamNumber || 1,
      playerName: existing.name,
      playernames: entries.map((e) => e.raw).join(', '),
      joined_players: joinedList,
      nr_players: entries.length,
    };
  }

  // Pick balanced team (fewest players first, tie-break lowest team number)
  const counts = new Map();
  for (let t = 1; t <= teamCount; t += 1) counts.set(t, 0);
  for (const e of entries) {
    if (e.teamNumber >= 1 && e.teamNumber <= teamCount) {
      counts.set(e.teamNumber, (counts.get(e.teamNumber) || 0) + 1);
    }
  }

  let assignedTeam = 1;
  const pref = Number(preferredTeam) || 0;
  if (pref >= 1 && pref <= teamCount) {
    assignedTeam = pref;
  } else {
    let minCount = Infinity;
    for (let t = 1; t <= teamCount; t += 1) {
      const c = counts.get(t) || 0;
      if (c < minCount) {
        minCount = c;
        assignedTeam = t;
      }
    }
  }

  const formattedEntry = `${assignedTeam}_${cleanName}`;
  const nextEntries = [...entries.map((e) => e.raw), formattedEntry];
  if (!joinedList.some((j) => String(j).trim().toLowerCase() === lowerTarget)) {
    joinedList.push(cleanName);
  }

  return {
    status: 'created',
    teamNumber: assignedTeam,
    playerName: cleanName,
    playernames: nextEntries.join(', '),
    joined_players: joinedList,
    nr_players: nextEntries.length,
  };
}
