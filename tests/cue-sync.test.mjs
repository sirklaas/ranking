import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DurableCueQueue,
  nextSessionCueVersion,
  extractCueVersion,
  stampHeadingsWithCueVersion,
  reconcileDisplaySession,
  coalescePendingCues,
} from '../src/lib/cueSync.mjs';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('Display revision guard never rolls back to an older server cueVersion even minutes into an outage', () => {
  const localSession = {
    id: 'show_1',
    current_fase: '10/06',
    headings: stampHeadingsWithCueVersion('{"_variant":"standard"}', 8),
    top3_state: JSON.stringify({ currentFase: '10/06', currentQuestion: { questionIndex: 6, phase: 'voting', votes: [], results: [] } }),
    joined_players: ['001 Klaas'],
    teamleaders: { team_1: { Klaas: 2 } },
  };

  // Server still stuck on cueVersion 5 (e.g. 30 seconds into internet blip, well past old 4-second window!)
  const staleServerPoll = {
    id: 'show_1',
    current_fase: '10/05',
    headings: stampHeadingsWithCueVersion('{"_variant":"standard"}', 5),
    top3_state: JSON.stringify({ currentFase: '10/05', currentQuestion: { questionIndex: 5, phase: 'results', votes: [], results: [] } }),
    joined_players: ['001 Klaas'],
    teamleaders: { team_1: { Klaas: 2 } },
  };

  const out1 = reconcileDisplaySession(localSession, staleServerPoll, 8, { stale: true });
  assert.equal(out1.protectedLocal, true);
  assert.equal(out1.session.current_fase, '10/06', 'Display must stay on 10/06 and never revert to 10/05');
  assert.equal(out1.acceptedCueVersion, 8);

  // Server catches up to cueVersion 8 and advances to 9 -> Display accepts cleanly
  const caughtUpPoll = {
    ...staleServerPoll,
    current_fase: '10/07',
    headings: stampHeadingsWithCueVersion('{"_variant":"standard"}', 9),
  };
  const out2 = reconcileDisplaySession(out1.session, caughtUpPoll, out1.acceptedCueVersion, { stale: false });
  assert.equal(out2.protectedLocal, false);
  assert.equal(out2.session.current_fase, '10/07');
  assert.equal(out2.acceptedCueVersion, 9);
});

test('DurableCueQueue persists across Presenter reload, coalesces intermediate outage slides safely, and flushes in order', async () => {
  const storage = createMemoryStorage();
  const sessionId = 'outage_sess';
  let networkOnline = false;
  const delivered = [];

  const sendFn = async (cue) => {
    if (!networkOnline) throw new Error('Network offline');
    delivered.push(cue);
  };

  const q1 = new DurableCueQueue({ sessionId, send: sendFn, storage, baseRetryMs: 0 });
  const v1 = nextSessionCueVersion(sessionId, 0, storage);
  const v2 = nextSessionCueVersion(sessionId, 0, storage);
  const v3 = nextSessionCueVersion(sessionId, 0, storage);
  assert.deepEqual([v1, v2, v3], [1, 2, 3]);

  // Operator resets on 01/01 then advances 07/05 -> 07/06 while internet is down
  q1.enqueue({ cueVersion: v1, data: { current_fase: '01/01', joined_players: [], teamleaders: {} } });
  q1.enqueue({ cueVersion: v2, data: { current_fase: '07/05' } });
  q1.enqueue({ cueVersion: v3, data: { current_fase: '07/06' } });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(delivered.length, 0);
  // Coalesced into 1 authoritative cue that still carries the 01/01 joined_players/teamleaders wipe!
  assert.equal(q1.getStatus().pendingCount, 1);
  q1.dispose();

  // Simulate Presenter browser tab reload with network restored
  networkOnline = true;
  const q2 = new DurableCueQueue({ sessionId, send: sendFn, storage, baseRetryMs: 0 });
  assert.equal(q2.getStatus().pendingCount, 1, 'unsent cue survived reload in localStorage');
  const ok = await q2.flush();
  assert.equal(ok, true);
  assert.equal(q2.getStatus().pendingCount, 0);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].cueVersion, 3);
  assert.equal(delivered[0].data.current_fase, '07/06');
  assert.deepEqual(delivered[0].data.joined_players, []);
  q2.dispose();
});

test('coalescePendingCues supersedes older voting module state when results cue is queued', () => {
  const votingCue = {
    action: 'cue_patch',
    cueVersion: 4,
    data: { top3_state: JSON.stringify({ currentQuestion: { phase: 'voting' } }) },
  };
  const resultsCue = {
    action: 'cue_patch',
    cueVersion: 5,
    data: { top3_state: JSON.stringify({ currentQuestion: { phase: 'results' } }) },
  };
  const merged = coalescePendingCues([votingCue], resultsCue, false);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].cueVersion, 5);
  assert.equal(JSON.parse(merged[0].data.top3_state).currentQuestion.phase, 'results');
});
