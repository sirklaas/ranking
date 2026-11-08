import test from 'node:test';
import assert from 'node:assert/strict';

const cache = await import('../src/lib/sessionCache.mjs').catch(() => null);

test('stale cache is used only for the same requested session', () => {
  assert.ok(cache, 'session cache matching must be available');
  const entry = { id: 'halloween-session', isLatest: true };
  assert.equal(cache.sessionCacheMatches(entry, 'christmas-session'), false);
  assert.equal(cache.sessionCacheMatches(entry, 'halloween-session'), true);
  assert.equal(cache.sessionCacheMatches(entry, 'latest'), true);
  assert.equal(cache.sessionCacheMatches({ id: 'halloween-session', isLatest: false }, 'latest'), false);
});
