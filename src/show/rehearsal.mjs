export function isJefRehearsal(session) {
  try {
    const headings = typeof session?.headings === 'string' ? JSON.parse(session.headings) : session?.headings;
    return headings?._jefRehearsal === true;
  } catch { return false; }
}

/** A rehearsal is reachable only by an explicit session ID, never via 'latest'. */
export async function getLatestAudienceSession(collection) {
  for (const filter of ['priority = 1', undefined]) {
    for (let page = 1; ; page++) {
      let result;
      try {
        result = await collection.getList(page, 50, { ...(filter ? { filter } : {}), sort: '-updated', $autoCancel: false });
      } catch (error) {
        if (filter) break;
        throw error;
      }
      const session = result.items.find(item => !isJefRehearsal(item));
      if (session) return session;
      if (page >= (result.totalPages || 1)) break;
    }
  }
  return null;
}
