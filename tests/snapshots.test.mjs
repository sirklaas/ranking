import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  writeSessionSnapshot,
  listSessionSnapshots,
  readSessionSnapshot,
  extractRestorableSessionData,
} from '../src/lib/snapshotsCore.mjs';

test('session snapshots isolate shows, preserve scores/cards/joins, and reject traversal', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ranking-snap-test-'));
  try {
    const recA = {
      id: 'showA123',
      showname: 'Christmas Show A',
      current_fase: '20/01',
      joined_players: ['Anna', 'Bram'],
      teamleaders: { team_1: { Anna: 2 } },
      endgame_state: { stage: 'revealed', usedCards: ['bad-santa'], scores: { 1: 14, 2: 8 } },
      unrelated_secret: 'should-not-copy',
    };
    const recB = {
      id: 'showB456',
      showname: 'Standard Show B',
      current_fase: '07/02',
      joined_players: ['Chris'],
      endgame_state: { stage: 'trailer', usedCards: [], scores: {} },
    };

    const snapA = writeSessionSnapshot('showA123', recA, {
      baseDir,
      reason: 'before_endgame_reset',
      actor: 'presenter',
      now: 1700000000000,
    });
    const snapB = writeSessionSnapshot('showB456', recB, {
      baseDir,
      reason: 'manual',
      actor: 'presenter',
      now: 1700000001000,
    });

    const listA = listSessionSnapshots('showA123', { baseDir });
    const listB = listSessionSnapshots('showB456', { baseDir });
    assert.equal(listA.length, 1);
    assert.equal(listB.length, 1);
    assert.equal(listA[0].id, snapA.id);
    assert.equal(listA[0].summary.joinedCount, 2);
    assert.equal(listA[0].summary.endgameStage, 'revealed');
    assert.equal(listB[0].id, snapB.id);

    // Cross-session read must return null (cannot read B's snapshot under A)
    assert.equal(readSessionSnapshot('showA123', snapB.id, { baseDir }), null);

    // Restorable payload preserves endgame/joins and strips unknown fields
    const loadedA = readSessionSnapshot('showA123', snapA.id, { baseDir });
    assert.ok(loadedA);
    assert.deepEqual(loadedA.data.joined_players, ['Anna', 'Bram']);
    assert.deepEqual(loadedA.data.endgame_state.usedCards, ['bad-santa']);
    assert.equal('unrelated_secret' in loadedA.data, false);
    assert.equal('unrelated_secret' in extractRestorableSessionData(recA), false);

    // Path traversal is rejected
    assert.throws(() => writeSessionSnapshot('../escape', recA, { baseDir }), /Invalid sessionId/);
    assert.throws(() => readSessionSnapshot('showA123', '../escape', { baseDir }), /Invalid snapshotId/);
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});

test('session snapshots prune oldest files beyond maxSnapshots', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ranking-snap-prune-'));
  try {
    for (let i = 0; i < 5; i += 1) {
      writeSessionSnapshot('showPrune1', { current_fase: `07/0${i + 1}` }, {
        baseDir,
        reason: `step-${i}`,
        now: 1700000000000 + i * 1000,
        maxSnapshots: 3,
      });
    }
    const list = listSessionSnapshots('showPrune1', { baseDir });
    assert.equal(list.length, 3);
    assert.equal(list[0].reason, 'step-4');
    assert.equal(list[2].reason, 'step-2');
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});
