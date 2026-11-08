/** Resolve a deliberately configured show record without falling back to a different show. */
export async function getMotherfileContext(pb, env = process.env) {
  const collection = (env.PB_MOTHERFILE_COLLECTION || 'motherfile').trim();
  const recordId = (env.PB_MOTHERFILE_RECORD_ID || '').trim();
  if (!collection || !recordId) throw new Error('A motherfile collection and record ID are required.');
  const record = await pb.collection(collection).getOne(recordId, { $autoCancel: false });
  if (!record?.id) throw new Error(`Configured motherfile ${collection}/${recordId} was not found.`);
  return {
    collection,
    recordId: record.id,
    trace: [{ strategy: 'env_record_id', collection, recordId: record.id, ok: true }],
  };
}
