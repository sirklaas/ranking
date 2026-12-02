/** Cache verified metadata per session; never invent a show when PocketBase is unavailable. */
export function createEndgameMetaResolver(load, { ttlMs = 3000 } = {}) {
  const cache = new Map();
  return async function resolve(sessionId) {
    const hit = cache.get(sessionId);
    if (hit && Date.now() - hit.at < ttlMs) return hit.meta;
    try {
      const meta = await load(sessionId);
      cache.set(sessionId, { at: Date.now(), meta });
      return meta;
    } catch (error) {
      if (hit) return hit.meta;
      throw new Error('Finale session metadata unavailable', { cause: error });
    }
  };
}
