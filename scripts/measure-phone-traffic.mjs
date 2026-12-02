#!/usr/bin/env node
/**
 * Measures per-phone payload sizes and bandwidth across every RankingNW game round
 * (120-player show simulation: legacy full-session poll vs compact ?view=phone + 304 Not Modified).
 */
import { buildCompactPhoneSession } from '../src/lib/phonePayload.mjs';
import standardPack from '../public/shows/standard/show.json' with { type: 'json' };

const PLAYER_COUNT = 120;
const TEAMS = 8;

const roster = Array.from({ length: PLAYER_COUNT }, (_, i) => {
  const t = String((i % TEAMS) + 1).padStart(3, '0');
  return `${t} Speler_${String(i + 1).padStart(3, '0')}`;
});

const votes120 = Array.from({ length: PLAYER_COUNT }, (_, i) => ({
  voterId: `pid_${i + 1}`,
  voterName: roster[i],
  teamNumber: (i % TEAMS) + 1,
  chosenPlayerId: roster[(i + 7) % PLAYER_COUNT],
  chosenPlayerName: `Speler_${String(((i + 7) % PLAYER_COUNT) + 1).padStart(3, '0')}`,
  idempotencyKey: `sess_120::top3:10/05::pid_${i + 1}`,
  timestamp: 1700000000000 + i,
}));

const krakendeSubs120 = Array.from({ length: PLAYER_COUNT }, (_, i) => ({
  playerId: `pid_${i + 1}`,
  playerName: roster[i],
  teamNumber: (i % TEAMS) + 1,
  positiveTrait: standardPack.krakende.positive[i % 24].id,
  negativeTrait: standardPack.krakende.negative[i % 24].id,
  timestamp: 1700000000000 + i,
}));

function makeFullSession(fase) {
  return {
    id: 'sess_120_venue',
    showname: 'Bedrijfsfeest Rotterdam',
    gamename: 'Bedrijfsfeest Rotterdam',
    city: 'Rotterdam',
    nr_teams: TEAMS,
    nr_players: PLAYER_COUNT,
    photocircle: '',
    current_fase: fase,
    playernames: roster.join(', '),
    joined_players: roster.slice(0, 110),
    teamleaders: {
      team_1: { Speler_001: 8, Speler_009: 7 },
      _voters: Object.fromEntries(roster.map((n, idx) => [`${(idx % TEAMS) + 1}:${n.slice(4)}`, 'Speler_001'])),
    },
    headings: JSON.stringify({ _variant: 'standard', _cueVersion: 14, ...standardPack.headings }),
    top3_state: JSON.stringify({
      currentFase: '10/05',
      allPlayerNames: roster,
      currentQuestion: { questionIndex: 5, phase: 'voting', votes: votes120, results: [] },
    }),
    top10_state: JSON.stringify({
      currentFase: '17/05',
      allPlayerNames: roster,
      currentQuestion: { questionIndex: 5, phase: 'voting', votes: votes120, results: [] },
    }),
    krakende_state: JSON.stringify({
      phase: 'positive-voting',
      language: 'nl',
      variant: 'standard',
      positiveTraits: standardPack.krakende.positive,
      negativeTraits: standardPack.krakende.negative,
      submissions: krakendeSubs120,
      revealedIndex: 24,
      completedPhases: [],
    }),
    endgame_state: { selectedCard: 'creatief', playbackState: 'paused', usedCards: ['wreed'], teamSelections: { creatief: 2 } },
  };
}

const ROUNDS = [
  { name: 'Intro Join (01/02)', fase: '01/02', rosterCached: false, durationSec: 60, intervalSec: 1.35 },
  { name: 'Intro Standby (01/05)', fase: '01/05', rosterCached: true, durationSec: 45, intervalSec: 3.15 },
  { name: 'Zitten & Staan (07/05)', fase: '07/05', rosterCached: true, durationSec: 30, intervalSec: 1.35 },
  { name: 'Top 3 Voting (10/05)', fase: '10/05', rosterCached: true, durationSec: 35, intervalSec: 1.35 },
  { name: 'Krakende (+13/02)', fase: '13/02', rosterCached: true, durationSec: 45, intervalSec: 1.35 },
  { name: 'Top 10 Voting (17/05)', fase: '17/05', rosterCached: true, durationSec: 35, intervalSec: 1.35 },
  { name: 'De Finale (20/01)', fase: '20/01', rosterCached: true, durationSec: 90, intervalSec: 1.35 },
];

console.log('=== RankingNW Phone Bandwidth & Poll Rate Measurement (120 Players) ===\n');
console.log(
  'Round'.padEnd(24) +
    'Legacy/poll'.padStart(13) +
    'Compact 200'.padStart(13) +
    'Unchanged 304'.padStart(15) +
    'KB/round/phone'.padStart(16) +
    '120p req/s'.padStart(12)
);
console.log('-'.repeat(93));

for (const r of ROUNDS) {
  const full = makeFullSession(r.fase);
  const fullBytes = Buffer.byteLength(JSON.stringify({ success: true, session: full }), 'utf8');
  const compact = buildCompactPhoneSession(full, {
    playerId: 'pid_1',
    playerName: '001 Speler_001',
    includeRoster: !r.rosterCached,
  });

  // In a round of `durationSec`: ~2 state changes return Compact 200 JSON; remaining polls return HTTP 304 (0-byte body, ~180B HTTP headers)
  const pollsPerRound = Math.ceil(r.durationSec / r.intervalSec);
  const full200Polls = Math.min(2, pollsPerRound);
  const cached304Polls = Math.max(0, pollsPerRound - full200Polls);
  const kbPerPhoneRound = (full200Polls * (compact.byteLength + 220) + cached304Polls * 180) / 1024;
  const reqPerSec120 = PLAYER_COUNT / r.intervalSec;

  console.log(
    r.name.padEnd(24) +
      `${(fullBytes / 1024).toFixed(1)} KB`.padStart(13) +
      `${(compact.byteLength / 1024).toFixed(2)} KB`.padStart(13) +
      `0.00 KB (304)`.padStart(15) +
      `${kbPerPhoneRound.toFixed(1)} KB`.padStart(16) +
      `${reqPerSec120.toFixed(1)}/s`.padStart(12)
  );
}
