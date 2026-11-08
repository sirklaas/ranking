import test from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../src/show/sessionSelection.mjs').catch(() => null);

test('a player joining with a code cannot silently join a different session', () => {
  assert.ok(mod, 'session selection must be available');
  const sessions = [{ id: 'halloween123' }, { id: 'christmas456' }];
  assert.equal(mod.findSessionForCode(sessions, 'christmas456')?.id, 'christmas456');
  assert.equal(mod.findSessionForCode(sessions, 'missing'), null);
  assert.equal(mod.findSessionForCode(sessions, null)?.id, 'halloween123');
});

test('ambiguous short codes do not select an arbitrary show', () => {
  assert.ok(mod, 'session selection must be available');
  assert.equal(mod.findSessionForCode([{ id: 'shared123' }, { id: 'shared456' }], 'shared'), null);
});
