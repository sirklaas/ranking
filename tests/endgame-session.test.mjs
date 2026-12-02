import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createEmptyEndgameSession,
  normalizeEndgameState,
  applyRankingCardMunten,
  buildSlimEndgamePayload,
  writeEndgameTmpSession,
  readEndgameTmpSession,
  clearEndgameTmpSession,
} from '../src/lib/endgameCore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Endgame session store isolates two shows completely on disk and RAM', () => {
  const sA = 'test_show_alpha';
  const sB = 'test_show_beta';
  clearEndgameTmpSession(sA, 'idle');
  clearEndgameTmpSession(sB, 'trailer');

  writeEndgameTmpSession(sA, {
    ...createEmptyEndgameSession('team_assigned'),
    activeCardId: 'dapper',
    activeTeamNumber: 2,
    assignments: { 2: 'dapper' },
    usedCards: ['wreed'],
  });

  const readA = readEndgameTmpSession(sA);
  const readB = readEndgameTmpSession(sB);

  assert.equal(readA.stage, 'team_assigned');
  assert.equal(readA.activeCardId, 'dapper');
  assert.deepEqual(readA.usedCards, ['wreed']);

  assert.equal(readB.stage, 'trailer');
  assert.equal(readB.activeCardId, '');
  assert.deepEqual(readB.usedCards, []);

  clearEndgameTmpSession(sA);
  clearEndgameTmpSession(sB);
});

test('applyRankingCardMunten computes all 8 Dutch RankingNW finale card rules across standard, halloween, and christmas', () => {
  const base = { 1: 10, 2: 11, 3: 6, 4: 2 };

  for (const showId of ['standard', 'halloween', 'christmas']) {
    const pack = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'public', 'shows', showId, 'show.json'), 'utf8')
    );
    const cards = pack.finaleCards;
    assert.equal(cards.length, 8);

    // 0: Jammer | jullie halveren (floor(11/2) = 5)
    assert.equal(applyRankingCardMunten(base, 2, cards[0].line1, cards[0].line2, 4)[2], 5);

    // 1: Lekker | 5 munten extra (10 + 5 = 15)
    assert.equal(applyRankingCardMunten(base, 1, cards[1].line1, cards[1].line2, 4)[1], 15);

    // 2: Geef 1 munt | aan elk team (Team 4 only has 2 coins, so gives 2 and floors at 0)
    assert.deepEqual(applyRankingCardMunten(base, 4, cards[2].line1, cards[2].line2, 4), {
      1: 11,
      2: 12,
      3: 6,
      4: 0,
    });

    // 3: Krijg 1 munt | van elk team
    assert.deepEqual(applyRankingCardMunten(base, 3, cards[3].line1, cards[3].line2, 4), {
      1: 9,
      2: 10,
      3: 9,
      4: 1,
    });

    // 4: Lever | 3 munten in (floors at 0)
    assert.equal(applyRankingCardMunten(base, 4, cards[4].line1, cards[4].line2, 4)[4], 0);

    // 5: Lekker | jullie verdubbelen (10 * 2 = 20)
    assert.equal(applyRankingCardMunten(base, 1, cards[5].line1, cards[5].line2, 4)[1], 20);

    // 6: Lever | 7 munten in (10 - 7 = 3)
    assert.equal(applyRankingCardMunten(base, 1, cards[6].line1, cards[6].line2, 4)[1], 3);

    // 7: Jullie | ver<span class="large-num">3</span>voudigen (6 * 3 = 18)
    assert.equal(applyRankingCardMunten(base, 3, cards[7].line1, cards[7].line2, 4)[3], 18);
  }
});

test('normalizeEndgameState converts legacy playbackState payloads and slim phone view never leaks outcomes', () => {
  const legacyPaused = normalizeEndgameState({
    playbackState: 'paused',
    selectedCard: 'sinister',
    usedCards: ['dapper'],
    teamSelections: { 1: 'dapper' },
  });
  assert.equal(legacyPaused.stage, 'card_selected');
  assert.equal(legacyPaused.activeCardId, 'sinister');
  assert.deepEqual(legacyPaused.usedCards, ['dapper']);

  const slim = buildSlimEndgamePayload(legacyPaused, {
    team: 2,
    photoAppDisabled: false,
    showId: 'halloween',
  });
  const slimJson = JSON.stringify(slim);
  assert.ok(slimJson.length < 160, `Expected ~100B slim JSON, got ${slimJson.length}B`);
  assert.equal(slim.s, 'card_selected');
  assert.equal(slim.c, 'sinister');
  assert.equal(slim.r, 0);
  // Ensure no outcome lines exist anywhere in slim phone response
  assert.ok(!slimJson.includes('verdubbelen'));
  assert.ok(!slimJson.includes('halveren'));
});
