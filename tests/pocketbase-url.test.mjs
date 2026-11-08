import test from 'node:test';
import assert from 'node:assert/strict';
const mod = await import('../src/lib/pocketbaseUrl.mjs').catch(() => null);
test('one explicit database URL is used consistently', () => {
  assert.ok(mod);
  assert.equal(mod.resolveConfiguredPocketBaseUrl('https://example.test/', undefined), 'https://example.test');
  assert.equal(mod.resolveConfiguredPocketBaseUrl(undefined, 'https://example.test'), 'https://example.test');
  assert.equal(mod.resolveConfiguredPocketBaseUrl('https://example.test/', 'https://example.test'), 'https://example.test');
});
test('conflicting explicit database URLs fail instead of crossing databases', () => {
  assert.ok(mod);
  assert.throws(() => mod.resolveConfiguredPocketBaseUrl('https://one.test', 'https://two.test'));
});
