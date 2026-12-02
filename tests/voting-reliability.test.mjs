import test from 'node:test';
import assert from 'node:assert/strict';
import {
  withSessionMutation,
  buildVoteIdempotencyKey,
  addTeamLeaderVote,
  applyTopVote,
  upsertCollectionVote,
  dedupeVotesByPlayer,
} from '../src/lib/sessionMutation.mjs';
import {
  getCachedSession,
  setCachedSession,
  invalidateSessionCache,
} from '../src/lib/sessionCache.mjs';
import { makeJefs, driveJefPhone } from '../src/lib/jef-bots.ts';

function createMockCollection() {
  const rows = [];
  let seq = 1;
  return {
    rows,
    async getFullList({ filter = '' } = {}) {
      let items = [...rows];
      for (const [, field, value] of filter.matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) {
        items = items.filter((item) => String(item[field]) === value);
      }
      return items;
    },
    async create(data) {
      const rec = { id: `rec_${seq++}`, ...data };
      rows.push(rec);
      return rec;
    },
    async update(id, patch) {
      const rec = rows.find((r) => r.id === id);
      if (!rec) throw new Error('Not found');
      Object.assign(rec, patch);
      return rec;
    },
    async delete(id) {
      const idx = rows.findIndex((r) => r.id === id);
      if (idx >= 0) rows.splice(idx, 1);
    },
  };
}

test('Top 3 & Top 10: 60 simultaneous votes + retries deduplicate cleanly and never false-confirm when closed or stale', async () => {
  const sessionId = 'sess_concurrent_60';
  let top3Raw = JSON.stringify({
    currentFase: '10/05',
    currentQuestion: { questionIndex: 5, phase: 'voting', votes: [], results: [] },
  });

  const voters = Array.from({ length: 60 }, (_, i) => ({
    voterId: `player_${i + 1}`,
    voterName: `001 Speler ${i + 1}`,
    teamNumber: (i % 6) + 1,
    chosenPlayerId: '002 Doelwit',
    chosenPlayerName: 'Doelwit',
  }));

  // Fire 60 initial votes + 30 retries concurrently through the session mutation queue
  const tasks = [...voters, ...voters.slice(0, 30)].map((v) =>
    withSessionMutation(sessionId, async () => {
      await new Promise((r) => setTimeout(r, 1));
      const res = applyTopVote(
        top3Raw,
        '10/05',
        {
          sessionId,
          fase: '10/05',
          questionIndex: 5,
          ...v,
          idempotencyKey: buildVoteIdempotencyKey(sessionId, 'top3:10/05', v.voterId),
        },
        { kind: 'top3' }
      );
      assert.equal(res.ok, true);
      if (res.mutated) {
        top3Raw = JSON.stringify(res.state);
      }
      return res;
    })
  );

  const results = await Promise.all(tasks);
  const finalState = JSON.parse(top3Raw);
  assert.equal(finalState.currentQuestion.votes.length, 60, 'exact 60 unique votes saved');
  assert.equal(results.filter((r) => r.deduplicated).length, 30, 'all 30 retries deduplicated');

  // Close round -> already-voted player gets truthful idempotent ack, new player gets 409 closed
  const closedRaw = JSON.stringify({
    ...finalState,
    currentQuestion: { ...finalState.currentQuestion, phase: 'results' },
  });

  const retryAfterClose = applyTopVote(
    closedRaw,
    '10/05',
    {
      sessionId,
      fase: '10/05',
      questionIndex: 5,
      ...voters[0],
    },
    { kind: 'top3' }
  );
  assert.equal(retryAfterClose.ok, true);
  assert.equal(retryAfterClose.deduplicated, true);

  const lateUnvotedPlayer = applyTopVote(
    closedRaw,
    '10/05',
    {
      sessionId,
      fase: '10/05',
      questionIndex: 5,
      voterId: 'late_player_999',
      voterName: 'Late Speler',
      teamNumber: 1,
      chosenPlayerId: '002 Doelwit',
      chosenPlayerName: 'Doelwit',
    },
    { kind: 'top3' }
  );
  assert.equal(lateUnvotedPlayer.ok, false, 'must NOT report success when round is closed');
  assert.equal(lateUnvotedPlayer.closed, true);
  assert.equal(lateUnvotedPlayer.status, 409);

  // Advance to 10/06 -> delayed retry from 10/05 MUST NOT land in 10/06!
  const nextQuestionRaw = JSON.stringify({
    currentFase: '10/06',
    currentQuestion: { questionIndex: 6, phase: 'voting', votes: [], results: [] },
  });
  const staleSlideRetry = applyTopVote(
    nextQuestionRaw,
    '10/06',
    {
      sessionId,
      fase: '10/05',
      questionIndex: 5,
      ...voters[0],
    },
    { kind: 'top3' }
  );
  assert.equal(staleSlideRetry.ok, false);
  assert.equal(staleSlideRetry.staleRound, true);
  assert.equal(staleSlideRetry.status, 409);

  // Top 10 behaves identically
  const top10Closed = applyTopVote(
    JSON.stringify({
      currentFase: '17/05',
      currentQuestion: { questionIndex: 5, phase: 'results', votes: [], results: [] },
    }),
    '17/05',
    {
      sessionId,
      fase: '17/05',
      questionIndex: 5,
      voterId: 'p1',
      voterName: 'Speler 1',
      teamNumber: 1,
      chosenPlayerId: '002 Andere',
      chosenPlayerName: 'Andere',
    },
    { kind: 'top10' }
  );
  assert.equal(top10Closed.ok, false);
  assert.equal(top10Closed.closed, true);
});

test('Zitten & Krakende collection votes serialize retries, heal duplicates, and count each player once', async () => {
  const collection = createMockCollection();
  const sessionId = 'sess_krakende';

  // Seed legacy duplicate rows for player_1 and verify self-healing on next retry
  await collection.create({ session_id: sessionId, player_id: 'player_1', fase: 'positive', trait_id: 'old_a' });
  await collection.create({ session_id: sessionId, player_id: 'player_1', fase: 'positive', trait_id: 'old_b' });
  assert.equal(collection.rows.length, 2);

  // Concurrent upserts across 20 players (each retrying twice)
  const calls = [];
  for (let i = 1; i <= 20; i++) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const pid = `player_${i}`;
      calls.push(
        withSessionMutation(`${sessionId}:krakende`, () =>
          upsertCollectionVote(collection, {
            filter: `session_id = "${sessionId}" && player_id = "${pid}" && fase = "positive"`,
            createData: {
              session_id: sessionId,
              player_id: pid,
              fase: 'positive',
              trait_id: `trait_${i}`,
            },
            updateData: {
              trait_id: `trait_${i}`,
            },
          })
        )
      );
    }
  }
  await Promise.all(calls);

  assert.equal(collection.rows.length, 20, 'exactly 20 rows remain after healing and 40 concurrent writes');
  assert.equal(dedupeVotesByPlayer(collection.rows).length, 20);
});

test('Team leader vote preserves voter choice for reload recovery and deduplicates by idempotencyKey', () => {
  const session = {
    id: 'leader_sess',
    current_fase: '01/07',
    nr_teams: 1,
    playernames: '001 Alice, 001 Bob',
    teamleaders: {},
  };
  const key = buildVoteIdempotencyKey('leader_sess', '01/07', 'pid_alice');
  const first = addTeamLeaderVote(session, {
    playerId: 'pid_alice',
    playerName: 'Alice',
    leaderName: 'Bob',
    teamNumber: 1,
    idempotencyKey: key,
  });
  assert.equal(first.team_1.Bob, 1);
  assert.equal(first._voters['1:Alice'], 'Bob');

  // Retry with same idempotency key does not double-count
  const second = addTeamLeaderVote(
    { ...session, teamleaders: first },
    {
      playerId: 'pid_alice',
      playerName: 'Alice',
      leaderName: 'Bob',
      teamNumber: 1,
      idempotencyKey: key,
    }
  );
  assert.equal(second.team_1.Bob, 1);
});

test('Shared session cache invalidates cleanly across vote routes and preserves rehearsal isolation', () => {
  invalidateSessionCache();
  setCachedSession('live_1', { id: 'live_1', headings: '{}' }, { isLatest: true });
  assert.equal(getCachedSession('live_1')?.id, 'live_1');
  assert.equal(getCachedSession('latest')?.id, 'live_1');

  invalidateSessionCache('live_1');
  assert.equal(getCachedSession('live_1'), null);
  assert.equal(getCachedSession('latest'), null);
});

test('Jef driver clicks vote-retry on failed request and dismisses 4G/5G welcome screen', () => {
  const bot = makeJefs(2, 1)[0];
  let welcomeClicks = 0;
  let retryClicks = 0;
  const state = { sessionId: 's1', fase: '10/05', phase: 'complete', playerName: bot.name, team: '1', turn: 'q5' };

  const makeEl = (action, onClick) => ({
    dataset: { jefAction: action },
    click: onClick,
    matches: () => false,
    getClientRects: () => [{}],
  });

  const memory = {};
  const welcomeDoc = {
    querySelector: () => ({ dataset: { rankingPhone: JSON.stringify(state) } }),
    querySelectorAll: (sel) =>
      sel === '[data-jef-action="mobile-data-continue"]'
        ? [makeEl('mobile-data-continue', () => welcomeClicks++)]
        : [],
    defaultView: { getComputedStyle: () => ({ visibility: 'visible', display: 'block', pointerEvents: 'auto' }) },
  };
  driveJefPhone(welcomeDoc, 's1', bot, memory, 1000);
  const msg1 = driveJefPhone(welcomeDoc, 's1', bot, memory, 10000);
  assert.ok(msg1?.includes('4G/5G'));
  assert.equal(welcomeClicks, 1);

  const retryDoc = {
    querySelector: () => ({ dataset: { rankingPhone: JSON.stringify(state) } }),
    querySelectorAll: (sel) =>
      sel === '[data-jef-action="vote-retry"]' ? [makeEl('vote-retry', () => retryClicks++)] : [],
    defaultView: { getComputedStyle: () => ({ visibility: 'visible', display: 'block', pointerEvents: 'auto' }) },
  };
  const msg2 = driveJefPhone(retryDoc, 's1', bot, memory, 12000);
  assert.ok(msg2?.includes('opnieuw verstuurd'));
  assert.equal(retryClicks, 1);
});
