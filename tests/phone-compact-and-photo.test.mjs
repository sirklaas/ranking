import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildCompactPhoneSession } from '../src/lib/phonePayload.mjs';
import { isAllowedPhotoReturnUrl, buildUniversalPhotoAppUrl } from '../src/lib/photoAppUrl.ts';
import { createWindow, createPeak, grade, worst, extractClientIp, classifyPhoneNetwork } from '../src/lib/healthCore.mjs';

test('Compact phone payload strips other players votes and cuts 120-player payload size by >90%', () => {
  const votes = Array.from({ length: 120 }, (_, i) => ({
    voterId: `p_${i}`,
    voterName: `001 Speler ${i}`,
    teamNumber: 1,
    chosenPlayerId: '002 Target',
    chosenPlayerName: 'Target',
    timestamp: 1000 + i,
  }));

  const fullSession = {
    id: 'sess_compact',
    showname: 'Show',
    city: 'Utrecht',
    nr_teams: 6,
    nr_players: 120,
    current_fase: '10/05',
    playernames: votes.map((v) => v.voterName).join(', '),
    headings: JSON.stringify({
      _variant: 'standard',
      _cueVersion: 11,
      '10/05': { heading: 'Wie is altijd te laat?', image: 'telaat.webp' },
      '10/06': { heading: 'Ongebruikte slide', image: 'other.webp' },
    }),
    top3_state: JSON.stringify({
      currentFase: '10/05',
      allPlayerNames: votes.map((v) => v.voterName),
      currentQuestion: {
        questionIndex: 5,
        phase: 'voting',
        votes,
        results: [{ playerName: 'Target', votes: 120, percentage: 100 }],
      },
    }),
  };

  const fullBytes = Buffer.byteLength(JSON.stringify(fullSession), 'utf8');
  const compact = buildCompactPhoneSession(fullSession, {
    playerId: 'p_42',
    playerName: '001 Speler 42',
    includeRoster: false,
  });

  assert(compact.byteLength < fullBytes * 0.1, `Expected >90% reduction, got ${compact.byteLength} vs ${fullBytes}`);
  assert.equal(compact.cueVersion, 11);
  assert.match(compact.etag, /^W\/"11-[0-9a-f]+"$/);

  const parsedTop3 = JSON.parse(compact.session.top3_state);
  assert.equal(parsedTop3.currentQuestion.voteCount, 120);
  assert.equal(parsedTop3.currentQuestion.votes.length, 1, 'only requesting player own vote is returned');
  assert.equal(parsedTop3.currentQuestion.votes[0].voterId, 'p_42');
  assert.equal(parsedTop3.currentQuestion.results.length, 0, 'results never leak to phone');
});

test('Universal Photo App returnUrl allowlist blocks open redirects and builds valid Leaseweb links', () => {
  assert.equal(isAllowedPhotoReturnUrl('https://ranking.pinkmilk.eu/player?code=abc'), true);
  assert.equal(isAllowedPhotoReturnUrl('https://pub.pinkmilk.eu/play'), true);
  assert.equal(isAllowedPhotoReturnUrl('http://localhost:3000/player'), true);
  assert.equal(isAllowedPhotoReturnUrl('/player?code=abc'), true);
  assert.equal(isAllowedPhotoReturnUrl('https://evil.example.com/phish'), false);
  assert.equal(isAllowedPhotoReturnUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedPhotoReturnUrl('//evil.example.com'), false);

  const link = buildUniversalPhotoAppUrl({
    sessionId: 'sess12345',
    showName: 'Kerst Show',
    playerName: 'Klaas',
    teamNumber: 3,
    returnUrl: 'https://ranking.pinkmilk.eu/player?code=sess12345',
    returnLabel: 'Terug naar Ranking',
  });
  assert(link.startsWith('/photo/media.html?'));
  assert(link.includes('showId=sess12345'));
  assert(link.includes('team=3'));
  assert(link.includes('returnUrl=https%3A%2F%2Franking.pinkmilk.eu'));

  // Verify self-hosted assets exist in both teamx and RankingNW public/photo (zero CDN dependency)
  for (const dir of ['/Users/mac/GitHubLocal/teamx/phone', '/Users/mac/GitHubLocal/RankingNW/public/photo']) {
    const html = fs.readFileSync(path.join(dir, 'media.html'), 'utf8');
    assert(!html.includes('unpkg.com'), `${dir}/media.html must not depend on unpkg.com`);
    assert(!html.includes('fonts.googleapis.com'), `${dir}/media.html must not depend on Google Fonts`);
    assert(fs.existsSync(path.join(dir, 'vendor/pocketbase.umd.js')));
    assert(fs.existsSync(path.join(dir, 'fonts/BarlowSemiCondensed-400.woff2')));
  }
});

test('healthCore grades event-loop lag, PB ping, and active phone ratios accurately', () => {
  const win = createWindow(5000);
  win.add(10, 1000);
  win.add(30, 2000);
  assert.equal(win.count(3000), 2);
  assert.equal(win.p95(3000), 30);

  const peak = createPeak(10000);
  peak.add(50, 1000);
  peak.add(100, 2000);
  peak.add(92, 3000);
  assert.equal(peak.max(3000), 100);
  assert.equal(grade('activeRatio', 92 / 100), 'ok');
  assert.equal(grade('activeRatio', 75 / 100), 'busy');
  assert.equal(grade('activeRatio', 50 / 100), 'bad');
  assert.equal(worst(['ok', 'busy']), 'busy');
});

test('extractClientIp and classifyPhoneNetwork split local Wi-Fi vs mobile data accurately (including iOS Safari)', () => {
  const venueHeaders = new Headers({ 'cf-connecting-ip': '84.104.22.10', 'x-forwarded-for': '84.104.22.10, 10.0.0.1' });
  const mobileHeaders = new Headers({ 'x-forwarded-for': '145.132.99.4, 172.16.0.1' });
  assert.equal(extractClientIp(venueHeaders), '84.104.22.10');
  assert.equal(extractClientIp(mobileHeaders), '145.132.99.4');
  assert.equal(extractClientIp(new Headers()), 'local');

  // iPhone on venue Wi-Fi (no navigator.connection hint, same public IP as Presenter)
  assert.equal(classifyPhoneNetwork({ ip: '84.104.22.10', hint: '' }, '84.104.22.10'), 'wifi');
  // iPhone on 4G/5G (no hint, different public IP from Presenter)
  assert.equal(classifyPhoneNetwork({ ip: '145.132.99.4', hint: '' }, '84.104.22.10'), 'mobile');
  // Android explicitly reporting cellular even on local test
  assert.equal(classifyPhoneNetwork({ ip: '127.0.0.1', hint: 'mobile' }, '127.0.0.1'), 'mobile');
  // Local LAN / localhost devices with no cellular hint
  assert.equal(classifyPhoneNetwork({ ip: '127.0.0.1', hint: '' }, '127.0.0.1'), 'wifi');
});
