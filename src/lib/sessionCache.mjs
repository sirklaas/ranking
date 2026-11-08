/** A cached session must never satisfy a request for a different session. */
export function sessionCacheMatches(entry, requestedId) {
  return Boolean(entry && requestedId && (entry.id === requestedId || (requestedId === 'latest' && entry.isLatest)));
}
