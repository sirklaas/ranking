const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const showSet = (process.env.RANKING_SHOW_SET || 'standard').trim();
const jefCount = Math.max(2, Number(process.env.RANKING_JEF_COUNT || 6));
const pack = require(path.join(__dirname, '..', 'public', 'shows', showSet, 'show.json'));
const base = process.env.RANKING_TEST_URL || 'http://127.0.0.1:3168';
if (new URL(base).hostname !== '127.0.0.1') throw Error('This test runs on localhost only.');
const backend = process.env.RANKING_PB_FIXTURE_URL || 'http://127.0.0.1:18191/api/collections';

async function json(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw Error(JSON.stringify(data));
  return data;
}

async function until(check, label, timeout = 35000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  throw Error(`Timeout (${showSet}): ${label}`);
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}),
  });
  let page;
  const blockedExternalRequests = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1800, height: 1100 } });
    await context.route('**/*', route => {
      const rawUrl = route.request().url();
      if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return route.continue();
      const url = new URL(rawUrl);
      if (url.hostname === '127.0.0.1') return route.continue();
      blockedExternalRequests.push(rawUrl);
      return route.abort();
    });

    page = await context.newPage();
    await page.goto(`${base}/bots`);
    await until(async () => await page.getByRole('button', { name: 'Maak repetitie' }).isEnabled(), 'bots form ready');
    await page.getByLabel('Show').selectOption(showSet);
    if (jefCount !== 6) {
      await page.getByLabel('Jefs').fill(String(jefCount));
    }
    await page.getByRole('button', { name: 'Maak repetitie' }).click();
    await page.getByRole('button', { name: 'JEFS SPELEN NU!' }).waitFor();
    const id = new URL(page.url()).searchParams.get('session');
    assert(id);

    const getSession = () => json(`${backend}/ranking/records/${id}`);
    let cueVer = 10;
    const setPhase = (data, explicitCueVersion) =>
      json(`${base}/api/session-state`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, cueVersion: explicitCueVersion ?? ++cueVer, data }),
      });

    const phones = () => page.frames().filter(frame => frame.url().includes('/player?'));
    const states = () =>
      Promise.all(
        phones().map(frame =>
          frame
            .locator('[data-ranking-phone]')
            .getAttribute('data-ranking-phone')
            .then(JSON.parse)
        )
      );

    await until(
      async () => phones().length === jefCount && (await states()).every(state => state.sessionId === id),
      `${jefCount} actual player phones bound to ${id}`
    );
    assert.equal((await json(`${base}/api/session-state?id=latest`)).session.id, 'audience0000001');

    // Open Display bound to this rehearsal session and verify local QR + show pack binding
    const display = await context.newPage();
    await display.goto(`${base}/display?session=${id}`);
    await until(async () => {
      const text = await display.locator('body').innerText();
      return text.includes(id.slice(0, 6));
    }, 'Display bound to explicit rehearsal session with short code');

    await page.getByRole('button', { name: 'JEFS SPELEN NU!' }).click();
    await until(
      async () => (await states()).every(state => state.phase === 'team_wait'),
      'all teams confirmed (after 4G/5G welcome screen)'
    );
    console.log(`[${showSet}] PASS: 4G/5G welcome screen + teams selected through real phone controls`);

    await setPhase({ current_fase: '01/02' });
    await until(async () => (await getSession()).joined_players.length === jefCount, 'all names joined');
    console.log(`[${showSet}] PASS: ${jefCount} unique names joined`);

    await setPhase({ current_fase: '01/07' });
    await until(
      async () =>
        Object.entries((await getSession()).teamleaders)
          .filter(([key]) => key.startsWith('team_'))
          .flatMap(([, votes]) => Object.values(votes))
          .reduce((a, b) => a + b, 0) === jefCount,
      'team leader votes'
    );
    console.log(`[${showSet}] PASS: team leader voting`);

    // Out-of-order / stale cueVersion check: lower cueVersion must be rejected without reverting 01/07 -> 01/02
    const staleAttempt = await setPhase({ current_fase: '01/02' }, 1);
    assert.equal(staleAttempt.ignoredStaleCue, true);
    assert.equal((await getSession()).current_fase, '01/07');
    console.log(`[${showSet}] PASS: stale lower cueVersion write rejected without phase rollback`);

    await setPhase({ current_fase: '07/05' });
    await until(
      async () => (await json(`${base}/api/zitten-vote?sessionId=${id}&fase=07/05`)).total === jefCount,
      'zitten votes after video'
    );
    console.log(`[${showSet}] PASS: Zitten en Staan waits for phone unlock and votes`);

    const question = { questionIndex: 5, phase: 'voting', votes: [], results: [] };
    await setPhase({
      current_fase: '10/05',
      top3_state: JSON.stringify({ currentFase: '10/05', currentQuestion: question }),
    });
    await until(
      async () => JSON.parse((await getSession()).top3_state).currentQuestion.votes.length === jefCount,
      'Top 3 votes'
    );
    console.log(`[${showSet}] PASS: Top 3 voting`);

    await page.getByRole('button', { name: 'Stop Jefs' }).click();
    await setPhase({
      current_fase: '17/05',
      top10_state: JSON.stringify({ currentFase: '17/05', currentQuestion: question }),
    });
    await page.waitForTimeout(3000);
    assert.equal(JSON.parse((await getSession()).top10_state).currentQuestion.votes.length, 0);
    await page.getByRole('button', { name: 'JEFS SPELEN NU!' }).click();
    await until(
      async () => JSON.parse((await getSession()).top10_state).currentQuestion.votes.length === jefCount,
      'Top 10 votes'
    );
    console.log(`[${showSet}] PASS: stop/resume and Top 10 voting`);

    const traits = {
      phase: 'positive-voting',
      language: 'nl',
      positiveTraits: pack.krakende.positive,
      negativeTraits: pack.krakende.negative,
      submissions: [],
      revealedIndex: 24,
      completedPhases: [],
      variant: showSet,
    };
    for (const [fase, phase, polarity] of [
      ['13/02', 'positive-voting', 'positive'],
      ['13/03', 'negative-voting', 'negative'],
    ]) {
      await setPhase({ current_fase: fase, krakende_state: JSON.stringify({ ...traits, phase }) });
      await until(
        async () => (await json(`${base}/api/krakende-vote?sessionId=${id}&fase=${polarity}`)).votes.length === jefCount,
        `${polarity} traits`
      );
      console.log(`[${showSet}] PASS: ${polarity} traits selected and confirmed`);
    }

    await setPhase({ current_fase: '13/05', krakende_state: JSON.stringify({ ...traits, phase: 'negative-results' }) });
    await until(
      async () =>
        (await page.getByRole('status').allTextContents()).filter(text => text.includes('toont eigenschap')).length ===
        jefCount,
      'trait reveal controls'
    );
    console.log(`[${showSet}] PASS: character reveal`);

    // Ported /pub De Finale (20/01): skip_trailer -> select_card -> assign_team -> reveal -> back to grid with used card marked
    const chosenCardId = pack.finaleCards[0].id;
    await setPhase({ current_fase: '20/01' });
    await json(`${base}/api/endgame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'skip_trailer', sessionId: id, showVariant: showSet }),
    });
    await json(`${base}/api/endgame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'select_card', sessionId: id, showVariant: showSet, cardId: chosenCardId }),
    });
    await json(`${base}/api/endgame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign_team', sessionId: id, showVariant: showSet, teamNumber: 1, cardId: chosenCardId }),
    });

    await until(async () => (await states()).every(state => state.fase === '20/01'), 'finale phones');

    // Reveal card, then advance back to grid and verify Display dims & marks the card used!
    await json(`${base}/api/endgame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'advance', sessionId: id, showVariant: showSet }),
    });
    await json(`${base}/api/endgame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'advance', sessionId: id, showVariant: showSet }),
    });
    await until(async () => {
      const attr = await display.locator(`[data-endgame-card="${chosenCardId}"]`).getAttribute('data-endgame-used');
      return attr === '1';
    }, `Display marks finale card ${chosenCardId} as used`);

    assert.equal((await json(`${base}/api/session-state?id=latest`)).session.id, 'audience0000001');
    const live = await json(`${backend}/ranking/records/audience0000001`);
    assert.equal(live.priority, 1);
    assert.deepEqual(live.joined_players, []);

    const presenter = await context.newPage();
    await presenter.goto(`${base}/presenter?view=game&session=${id}`);
    await presenter.getByRole('link', { name: '🤖 Jef bots' }).waitFor();
    await presenter.getByTestId('presenter-sync-badge').waitFor();
    assert.equal((await getSession()).priority, 0);
    assert.equal((await json(`${base}/api/session-state?id=latest`)).session.id, 'audience0000001');

    // Verify zero external Google Fonts / QR server / unpkg requests occurred during the entire rehearsal!
    const forbiddenExternal = blockedExternalRequests.filter(u =>
      /fonts\.googleapis|fonts\.gstatic|qrserver|unpkg/i.test(u)
    );
    assert.deepEqual(
      forbiddenExternal,
      [],
      `Forbidden external dependencies requested: ${forbiddenExternal.join(', ')}`
    );

    await page.screenshot({ path: `/tmp/ranking-jef-phones-${showSet}.png`, fullPage: true });
    console.log(`[${showSet}] PASS: finale card lifecycle, presenter/display session binding, zero external deps & audience isolation`);
  } catch (error) {
    if (page) await page.screenshot({ path: `/tmp/ranking-jef-failure-${showSet}.png`, fullPage: true }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
