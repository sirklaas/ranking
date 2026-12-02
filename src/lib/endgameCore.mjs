import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';

/**
 * Pure session-scoped Endgame core (shared between Next.js /api/endgame and Node unit tests).
 */

const sessionByShow = new Map();

export function createEmptyEndgameSession(stage = 'trailer') {
  return {
    stage,
    activeCardId: '',
    activeTeamNumber: 0,
    assignments: {},
    revealed: [],
    calculated: [],
    usedCards: [],
    calculatedCards: [],
    muntenEnabled: false,
    scores: {},
    prevScores: {},
    updatedAt: Date.now(),
  };
}

export function endgameSessionFile(sessionId) {
  return `/tmp/ranking-endgame-${String(sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '')}.json`;
}

export function normalizeEndgameState(raw) {
  if (!raw) return null;
  let obj = null;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  } else if (typeof raw === 'object') {
    obj = raw;
  }
  if (!obj) return null;

  if (typeof obj.stage === 'string') {
    return {
      ...createEmptyEndgameSession(obj.stage),
      ...obj,
      assignments: obj.assignments || {},
      revealed: Array.isArray(obj.revealed) ? [...obj.revealed] : [],
      calculated: Array.isArray(obj.calculated) ? [...obj.calculated] : [],
      usedCards: Array.isArray(obj.usedCards) ? [...obj.usedCards] : [],
      calculatedCards: Array.isArray(obj.calculatedCards) ? [...obj.calculatedCards] : [],
      scores: obj.scores ? { ...obj.scores } : {},
      prevScores: obj.prevScores ? { ...obj.prevScores } : {},
      muntenEnabled: Boolean(obj.muntenEnabled),
      updatedAt: Number(obj.updatedAt) || Date.now(),
    };
  }

  // Legacy playbackState conversion ('trailer' | 'grid' | 'paused' | 'playing' | 'finished' | 'endtitle')
  const pbState = String(obj.playbackState || 'trailer');
  const selectedCard = typeof obj.selectedCard === 'string' ? obj.selectedCard : '';
  const usedCards = Array.isArray(obj.usedCards) ? [...obj.usedCards] : [];
  let stage = 'trailer';
  if (pbState === 'endtitle') stage = 'finale';
  else if (pbState === 'playing' || pbState === 'finished') stage = 'revealed';
  else if (pbState === 'paused' && selectedCard) stage = 'card_selected';
  else if (pbState === 'grid' || usedCards.length > 0) stage = 'idle';

  return {
    ...createEmptyEndgameSession(stage),
    activeCardId: selectedCard,
    usedCards,
    assignments: obj.teamSelections ? { ...obj.teamSelections } : {},
    updatedAt: Number(obj.timestamp) || Date.now(),
  };
}

export function applyRankingCardMunten(currentScores, targetTeam, line1, line2, nrTeams) {
  const next = {};
  const totalTeams = Math.max(1, Number(nrTeams) || 4);
  for (let t = 1; t <= totalTeams; t++) {
    next[t] = Math.max(0, Math.round(Number(currentScores?.[t]) || 0));
  }
  const text = `${line1 || ''} ${line2 || ''}`.replace(/<[^>]+>/g, '').toLowerCase();
  const cur = next[targetTeam] ?? 0;

  if (text.includes('halveren')) {
    next[targetTeam] = Math.floor(cur / 2);
  } else if (text.includes('verdubbelen')) {
    next[targetTeam] = cur * 2;
  } else if (text.includes('ver3voudigen') || text.includes('verdrievoudigen')) {
    next[targetTeam] = cur * 3;
  } else if (text.includes('5 munten extra')) {
    next[targetTeam] = cur + 5;
  } else if (text.includes('geef 1 munt') && text.includes('elk team')) {
    let given = 0;
    for (let t = 1; t <= totalTeams; t++) {
      if (t === targetTeam) continue;
      if (cur - given > 0) {
        next[t] = (next[t] ?? 0) + 1;
        given += 1;
      }
    }
    next[targetTeam] = Math.max(0, cur - given);
  } else if (text.includes('krijg 1 munt') && text.includes('elk team')) {
    let received = 0;
    for (let t = 1; t <= totalTeams; t++) {
      if (t === targetTeam) continue;
      if ((next[t] ?? 0) > 0) {
        next[t] -= 1;
        received += 1;
      }
    }
    next[targetTeam] = cur + received;
  } else if (text.includes('lever') && text.includes('3 munten')) {
    next[targetTeam] = Math.max(0, cur - 3);
  } else if (text.includes('lever') && text.includes('7 munten')) {
    next[targetTeam] = Math.max(0, cur - 7);
  }

  return next;
}

export function buildSlimEndgamePayload(session, { team = 0, photoAppDisabled = false, showId = 'standard' } = {}) {
  const teamNum = Number(team) || 0;
  return {
    s: session.stage,
    c: session.activeCardId,
    t: session.activeTeamNumber,
    n: session.activeTeamNumber ? `Team ${session.activeTeamNumber}` : '',
    m: teamNum ? session.assignments?.[teamNum] || '' : '',
    r: teamNum && Array.isArray(session.revealed) && session.revealed.includes(teamNum) ? 1 : 0,
    sc: session.muntenEnabled && teamNum ? (session.scores?.[teamNum] ?? null) : null,
    p: photoAppDisabled ? 1 : 0,
    v: showId,
  };
}

export function getEndgameMapStore() {
  return sessionByShow;
}

export function readEndgameTmpSession(sessionId) {
  let s = sessionByShow.get(sessionId);
  if (!s) {
    try {
      const raw = readFileSync(endgameSessionFile(sessionId), 'utf8');
      s = normalizeEndgameState(raw) ?? createEmptyEndgameSession('trailer');
    } catch {
      s = createEmptyEndgameSession('trailer');
    }
    sessionByShow.set(sessionId, s);
  }
  return s;
}

export function writeEndgameTmpSession(sessionId, state) {
  const stamped = { ...state, updatedAt: Date.now() };
  sessionByShow.set(sessionId, stamped);
  try {
    writeFileSync(endgameSessionFile(sessionId), JSON.stringify(stamped), 'utf8');
  } catch {}
  return stamped;
}

export function clearEndgameTmpSession(sessionId, stage = 'idle') {
  const fresh = createEmptyEndgameSession(stage);
  sessionByShow.set(sessionId, fresh);
  try {
    unlinkSync(endgameSessionFile(sessionId));
  } catch {}
  return fresh;
}
