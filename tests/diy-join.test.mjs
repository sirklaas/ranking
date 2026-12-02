import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isDiyJoinMode,
  normalizePlayerDisplayName,
  registerDiyPlayer,
} from '../src/lib/diyJoinCore.mjs';

test('isDiyJoinMode respects explicit _joinMode and auto-enables when playernames is empty', () => {
  assert.equal(isDiyJoinMode({ playernames: '', headings: '{}' }), true);
  assert.equal(isDiyJoinMode({ playernames: '1_Anna, 2_Bram', headings: '{}' }), false);
  assert.equal(isDiyJoinMode({ playernames: '1_Anna', headings: JSON.stringify({ _joinMode: 'diy' }) }), true);
  assert.equal(isDiyJoinMode({ playernames: '', headings: JSON.stringify({ _joinMode: 'roster' }) }), false);
});

test('normalizePlayerDisplayName strips commas/prefixes and capitalizes cleanly', () => {
  assert.equal(normalizePlayerDisplayName('  klaas  '), 'Klaas');
  assert.equal(normalizePlayerDisplayName('1_sanne, de vries'), 'Sanne de vries');
  assert.equal(normalizePlayerDisplayName(''), '');
});

test('registerDiyPlayer balances teams, detects duplicates, and allows re-claiming', () => {
  let playernames = '';
  let joined = [];

  const r1 = registerDiyPlayer({ existingPlayernames: playernames, existingJoined: joined, nrTeams: 3, rawName: 'anna' });
  assert.equal(r1.status, 'created');
  assert.equal(r1.teamNumber, 1);
  assert.equal(r1.playerName, 'Anna');
  playernames = r1.playernames;
  joined = r1.joined_players;

  const r2 = registerDiyPlayer({ existingPlayernames: playernames, existingJoined: joined, nrTeams: 3, rawName: 'bram' });
  assert.equal(r2.teamNumber, 2);
  playernames = r2.playernames;
  joined = r2.joined_players;

  const r3 = registerDiyPlayer({ existingPlayernames: playernames, existingJoined: joined, nrTeams: 3, rawName: 'chris' });
  assert.equal(r3.teamNumber, 3);
  playernames = r3.playernames;
  joined = r3.joined_players;

  const r4 = registerDiyPlayer({ existingPlayernames: playernames, existingJoined: joined, nrTeams: 3, rawName: 'dana' });
  assert.equal(r4.teamNumber, 1);
  assert.equal(r4.playernames, '1_Anna, 2_Bram, 3_Chris, 1_Dana');
  assert.deepEqual(r4.joined_players, ['Anna', 'Bram', 'Chris', 'Dana']);

  // Duplicate check
  const dup = registerDiyPlayer({ existingPlayernames: r4.playernames, existingJoined: r4.joined_players, nrTeams: 3, rawName: 'ANNA' });
  assert.equal(dup.status, 'duplicate');
  assert.equal(dup.existingName, 'Anna');
  assert.equal(dup.existingTeam, 1);

  // Returning player re-claim
  const reclaim = registerDiyPlayer({ existingPlayernames: r4.playernames, existingJoined: [], nrTeams: 3, rawName: 'anna', allowExisting: true });
  assert.equal(reclaim.status, 'existing');
  assert.equal(reclaim.teamNumber, 1);
  assert.deepEqual(reclaim.joined_players, ['Anna']);
});
