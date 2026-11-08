import test from 'node:test';
import assert from 'node:assert/strict';

async function resolver() {
  const mod = await import('../src/lib/motherfileContext.mjs').catch(() => null);
  assert.ok(mod, 'motherfile resolver should be independently testable');
  return mod.getMotherfileContext;
}

function fakeDatabase(records) {
  const calls = [];
  return { calls, collection(name) { return {
    async getOne(id) { calls.push([name, id]); if (!records[`${name}/${id}`]) throw new Error('missing'); return { id }; },
    async getList() { calls.push([name, 'list']); return { items: [{ id: 'wrong-show' }] }; },
    async create() { calls.push([name, 'create']); return { id: 'wrong-show' }; },
  }; } };
}

test('a configured motherfile is selected without touching the Halloween fallback', async () => {
  const getContext = await resolver();
  const db = fakeDatabase({ 'motherfile/christmas-record': true, 'motherfile/vb0waum2c1yevsg': true });
  const result = await getContext(db, { PB_MOTHERFILE_COLLECTION: 'motherfile', PB_MOTHERFILE_RECORD_ID: 'christmas-record' });
  assert.equal(result.recordId, 'christmas-record');
  assert.deepEqual(db.calls, [['motherfile', 'christmas-record']]);
});

test('a missing configured motherfile fails instead of selecting or creating another show', async () => {
  const getContext = await resolver();
  const db = fakeDatabase({ 'motherfile/vb0waum2c1yevsg': true });
  await assert.rejects(() => getContext(db, { PB_MOTHERFILE_COLLECTION: 'motherfile', PB_MOTHERFILE_RECORD_ID: 'missing' }));
  assert.deepEqual(db.calls, [['motherfile', 'missing']]);
});
