// Shared across route bundles in the single Node process used by this app.
const key = Symbol.for('ranking.sessionMutations');
const queues = (globalThis[key] ||= new Map());

export async function withSessionMutation(sessionId, operation) {
  const lockKey = String(sessionId || 'global');
  const previous = queues.get(lockKey) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  queues.set(lockKey, current);
  await previous.catch(() => {});
  try {
    return await operation();
  } finally {
    release();
    if (queues.get(lockKey) === current) queues.delete(lockKey);
  }
}

export function buildVoteIdempotencyKey(sessionId, roundOrPhaseId, playerId) {
  const s = String(sessionId || '').trim();
  const r = String(roundOrPhaseId || '').trim();
  const p = String(playerId || '').trim();
  return `${s}::${r}::${p}`;
}

export function addTeamLeaderVote(session, { playerId, playerName, leaderName, teamNumber, idempotencyKey }) {
  const clean = (value) => String(value || '').replace(/^\d+[\s_-]*/, '').trim();
  const names = String(session.playernames || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const unprefixed = names.filter((name) => !/^\d{3}\s/.test(name));
  const size = Math.ceil(unprefixed.length / Math.max(1, Number(session.nr_teams) || 1));
  const members = names
    .filter((name) => {
      const match = name.match(/^(\d{3})\s/);
      return (match ? Number(match[1]) : Math.floor(unprefixed.indexOf(name) / Math.max(1, size)) + 1) === Number(teamNumber);
    })
    .map(clean);
  const voter = clean(playerName);
  const leader = clean(leaderName);
  if (session.current_fase !== '01/07' || !members.includes(voter) || !members.includes(leader) || voter === leader) {
    throw new Error('Ongeldige teamleiderstem.');
  }
  const votes =
    typeof session.teamleaders === 'string'
      ? JSON.parse(session.teamleaders || '{}')
      : structuredClone(session.teamleaders || {});

  const voterKey = `${teamNumber}:${voter}`;
  const idemKey =
    idempotencyKey ||
    buildVoteIdempotencyKey(session.id || 'session', '01/07', playerId || voterKey);

  if (votes._voters?.[voterKey] || votes._idempotency?.[idemKey]) {
    return votes;
  }

  const teamKey = `team_${teamNumber}`;
  votes[teamKey] = { ...votes[teamKey], [leader]: (votes[teamKey]?.[leader] || 0) + 1 };
  votes._voters = { ...votes._voters, [voterKey]: leader };
  votes._idempotency = { ...(votes._idempotency || {}), [idemKey]: leader };
  return votes;
}

/**
 * Pure, deterministic mutation helper for Top 3 and Top 10 votes.
 * Prevents silent false-positives when closed or when a late retry arrives on the next question.
 */
export function applyTopVote(rawState, sessionFase, payload, { kind = 'top3' } = {}) {
  const {
    sessionId,
    fase,
    questionIndex,
    voterId,
    voterName,
    teamNumber,
    chosenPlayerId,
    chosenPlayerName,
    idempotencyKey,
  } = payload || {};

  if (!sessionId || !voterId || !chosenPlayerId) {
    return { ok: false, status: 400, error: 'Verplichte stemgegevens ontbreken.', state: null };
  }

  let parsed = null;
  if (rawState) {
    try {
      parsed = typeof rawState === 'string' ? JSON.parse(rawState) : structuredClone(rawState);
    } catch {
      parsed = null;
    }
  }

  const expectedPrefix = kind === 'top3' ? '10/' : '17/';
  const trailerFase = kind === 'top3' ? '10/01' : '17/01';
  const activeFase = String(sessionFase || parsed?.currentFase || fase || '');

  // Reject late retry if the show already moved to a different slide
  if (fase && sessionFase && String(fase) !== String(sessionFase)) {
    return {
      ok: false,
      status: 409,
      closed: true,
      staleRound: true,
      error: 'Deze stemronde is al afgesloten (volgende vraag actief).',
      state: parsed,
    };
  }

  // Reject if session is on trailer or outside this round group entirely
  if (sessionFase && (!String(sessionFase).startsWith(expectedPrefix) || sessionFase === trailerFase)) {
    return {
      ok: false,
      status: 409,
      closed: true,
      error: 'Stemmen is op dit moment niet geopend.',
      state: parsed,
    };
  }

  const derivedIndex = activeFase.includes('/') ? parseInt(activeFase.split('/')[1] || '0', 10) : 0;
  const defaultPhase =
    activeFase.startsWith(expectedPrefix) && activeFase !== trailerFase ? 'voting' : 'intro';

  const currentQuestion =
    parsed && typeof parsed === 'object' && parsed.currentQuestion && typeof parsed.currentQuestion === 'object'
      ? parsed.currentQuestion
      : { questionIndex: derivedIndex, phase: defaultPhase, votes: [], results: [] };

  if (
    typeof questionIndex === 'number' &&
    typeof currentQuestion.questionIndex === 'number' &&
    parsed?.currentFase &&
    (!fase || parsed.currentFase === fase) &&
    currentQuestion.questionIndex !== questionIndex
  ) {
    return {
      ok: false,
      status: 409,
      closed: true,
      staleRound: true,
      error: 'Deze vraag is niet meer actief.',
      state: parsed,
    };
  }

  const state = {
    allPlayerNames: Array.isArray(parsed?.allPlayerNames) ? parsed.allPlayerNames : [],
    currentFase: parsed?.currentFase || activeFase,
    ...(parsed && typeof parsed === 'object' ? parsed : {}),
    currentQuestion: {
      questionIndex:
        typeof currentQuestion.questionIndex === 'number' ? currentQuestion.questionIndex : derivedIndex,
      phase: currentQuestion.phase || defaultPhase,
      votes: Array.isArray(currentQuestion.votes) ? [...currentQuestion.votes] : [],
      results: Array.isArray(currentQuestion.results) ? currentQuestion.results : [],
    },
  };

  // On Top 3 question slides, 'intro' or unset defaults to 'voting' (consistent with PlayerView)
  if (kind === 'top3' && activeFase.startsWith('10/') && activeFase !== '10/01' && state.currentQuestion.phase === 'intro') {
    state.currentQuestion.phase = 'voting';
  }

  const roundScope = state.currentFase || activeFase || `q${state.currentQuestion.questionIndex}`;
  const resolvedKey =
    idempotencyKey || buildVoteIdempotencyKey(sessionId, `${kind}:${roundScope}`, voterId);

  const existingVotes = state.currentQuestion.votes;
  const existingIdx = existingVotes.findIndex((v) => {
    if (!v) return false;
    if (v.idempotencyKey && v.idempotencyKey === resolvedKey) return true;
    if (v.voterId === voterId) return true;
    if (kind === 'top3' && voterName && voterName !== 'Speler' && v.voterName === voterName) return true;
    return false;
  });

  if (existingIdx >= 0) {
    // Truthful idempotency: this voter's choice is already recorded in the active question!
    return {
      ok: true,
      status: 200,
      deduplicated: true,
      mutated: false,
      idempotencyKey: resolvedKey,
      state,
    };
  }

  if (state.currentQuestion.phase !== 'voting') {
    return {
      ok: false,
      status: 409,
      closed: true,
      error: 'De stemronde is al gesloten.',
      state,
    };
  }

  const newVote = {
    voterId,
    voterName: voterName || 'Speler',
    teamNumber: Number(teamNumber) || 0,
    chosenPlayerId,
    chosenPlayerName: chosenPlayerName || chosenPlayerId,
    idempotencyKey: resolvedKey,
    timestamp: Date.now(),
  };

  const nextState = {
    ...state,
    currentFase: state.currentFase || activeFase,
    currentQuestion: {
      ...state.currentQuestion,
      phase: 'voting',
      votes: [...existingVotes, newVote],
    },
  };

  return {
    ok: true,
    status: 200,
    deduplicated: false,
    mutated: true,
    idempotencyKey: resolvedKey,
    state: nextState,
  };
}

/**
 * Serialized, self-healing upsert for per-vote PocketBase collections (zitten_votes, krakende_votes).
 * Guarantees at most 1 vote per (session_id, fase, player_id) even without DB unique constraints.
 */
export async function upsertCollectionVote(collection, { filter, createData, updateData }) {
  const existing = await collection.getFullList({
    filter,
    $autoCancel: false,
  });

  if (existing.length > 0) {
    const primary = existing[0];
    const updated = await collection.update(primary.id, updateData, { $autoCancel: false });
    if (existing.length > 1) {
      await Promise.all(
        existing.slice(1).map((dup) => collection.delete(dup.id, { $autoCancel: false }).catch(() => {}))
      );
    }
    return { record: updated, deduplicated: true };
  }

  const created = await collection.create(createData, { $autoCancel: false });
  return { record: created, deduplicated: false };
}

/** Deduplicate collection vote records by player_id (latest wins) when computing tallies. */
export function dedupeVotesByPlayer(records, playerField = 'player_id') {
  if (!Array.isArray(records)) return [];
  const byPlayer = new Map();
  for (const rec of records) {
    const pid = rec?.[playerField] || rec?.id;
    if (pid) byPlayer.set(String(pid), rec);
  }
  return Array.from(byPlayer.values());
}
