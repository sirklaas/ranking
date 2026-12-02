import test from 'node:test';
import assert from 'node:assert/strict';
import { makeJefs, jefRandom, driveJefPhone } from '../src/lib/jef-bots.ts';
import { isJefRehearsal, getLatestAudienceSession } from '../src/show/rehearsal.mjs';
import { findSessionForCode } from '../src/show/sessionSelection.mjs';
import { sessionCacheMatches } from '../src/lib/sessionCache.mjs';
import { withSessionMutation, addTeamLeaderVote } from '../src/lib/sessionMutation.mjs';

test('Jefs have unique identities and at least two players per team', () => {
  const bots = makeJefs(24, 6);
  assert.equal(new Set(bots.map(bot => bot.name)).size, 24);
  for (let team = 1; team <= 6; team++) assert.equal(bots.filter(bot => bot.team === team).length, 4);
  for (const args of [[1, 1], [25, 3], [6, 4], [6.5, 2], [6, 0]]) assert.throws(() => makeJefs(...args));
  assert.equal(jefRandom('same'), jefRandom('same'));
  assert.notEqual(jefRandom('jef1'), jefRandom('jef2'));
});

test('rehearsals never replace the live session, even if cached or highest priority', async () => {
  const rehearsal = { id: 'jefs', headings: '{"_jefRehearsal":true}', priority: 1 };
  const live = { id: 'real', headings: '{}' };
  assert(isJefRehearsal(rehearsal));
  assert.equal(findSessionForCode([rehearsal, live], null), live);
  assert.equal(findSessionForCode([rehearsal, live], 'jefs'), rehearsal);
  assert.equal(sessionCacheMatches({ id: 'jefs', data: rehearsal, isLatest: true }, 'latest'), false);
  const selected = await getLatestAudienceSession({ getList: async (page, size, options) => ({ items: options.filter ? [rehearsal] : [rehearsal, live], totalPages: 1 }) });
  assert.equal(selected, live);
});

test('phone driver respects session, reaction delay, disabled controls and duplicate clicks', () => {
  const bot = makeJefs(2, 1)[0];
  let clicks = 0;
  let disabled = true;
  const button = { click: () => clicks++, matches: () => disabled, getClientRects: () => [{}] };
  const state = { sessionId: 'test', fase: '07/05', phase: 'complete', playerName: bot.name, team: '1', turn: '' };
  const doc = { querySelector: () => ({ dataset: { rankingPhone: JSON.stringify(state) } }), querySelectorAll: () => [button], defaultView: { getComputedStyle: () => ({ visibility: 'visible', display: 'block', pointerEvents: 'auto' }) } };
  const memory = {};
  assert.equal(driveJefPhone(doc, 'wrong', bot, memory, 10000), null);
  assert.equal(driveJefPhone(doc, 'test', bot, memory, 10000), null);
  assert.equal(driveJefPhone(doc, 'test', bot, memory, 20000), null);
  disabled = false;
  assert(driveJefPhone(doc, 'test', bot, memory, 21000));
  assert.equal(driveJefPhone(doc, 'test', bot, memory, 30000), null);
  assert.equal(clicks, 1);
});

test('simultaneous leader votes survive, retries count once, and self-votes fail', async () => {
  const bots = makeJefs(6, 3);
  const session = { current_fase: '01/07', nr_teams: 3, playernames: bots.map(bot => bot.name).join(', '), teamleaders: {} };
  const cast = bot => withSessionMutation('same-session', async () => {
    const snapshot = structuredClone(session);
    await new Promise(resolve => setTimeout(resolve, 3));
    session.teamleaders = addTeamLeaderVote(snapshot, { playerName: bot.name, leaderName: bots.find(other => other.team === bot.team && other.index !== bot.index).name, teamNumber: bot.team });
  });
  await Promise.all([...bots, ...bots].map(cast));
  assert.equal(Object.entries(session.teamleaders).filter(([key]) => key.startsWith('team_')).flatMap(([, values]) => Object.values(values)).reduce((a, b) => a + b, 0), 6);
  assert.throws(() => addTeamLeaderVote(session, { playerName: bots[0].name, leaderName: bots[0].name, teamNumber: 1 }));
  await assert.rejects(withSessionMutation('same-session', () => { throw Error('failure'); }));
  assert.equal(await withSessionMutation('same-session', () => 'released'), 'released');
});
