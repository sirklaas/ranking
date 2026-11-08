import test from 'node:test';
import assert from 'node:assert/strict';
import { broadcastSessionPatch, subscribeToLocalSessionSync } from '../src/lib/localDisplaySync.ts';

test('localDisplaySync handles non-browser environment safely without errors', () => {
  assert.doesNotThrow(() => {
    broadcastSessionPatch('session-123', { current_fase: '10/05' });
  });

  const unsubscribe = subscribeToLocalSessionSync(() => {});
  assert.equal(typeof unsubscribe, 'function');
  assert.doesNotThrow(() => unsubscribe());
});
