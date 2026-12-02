import test from 'node:test';
import assert from 'node:assert/strict';
import { createEndgameMetaResolver } from '../src/lib/endgameMeta.mjs';

test('finale metadata retains the last verified show for the same session during a backend outage', async () => {
  let online = true;
  const resolve = createEndgameMetaResolver(async id => {
    if (!online) throw new Error('offline');
    return { showId: id === 'a' ? 'christmas' : 'halloween', nrTeams: 8 };
  }, { ttlMs: 0 });
  assert.equal((await resolve('a')).showId, 'christmas');
  assert.equal((await resolve('b')).showId, 'halloween');
  online = false;
  assert.equal((await resolve('a')).showId, 'christmas');
  assert.equal((await resolve('b')).showId, 'halloween');
  await assert.rejects(resolve('unknown'), /metadata unavailable/i);
  online = true;
  assert.equal((await resolve('unknown')).showId, 'halloween');
});
