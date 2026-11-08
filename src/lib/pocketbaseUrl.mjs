/** Resolve the public database setting identically for browser and server. */
export function resolveConfiguredPocketBaseUrl(first, second) {
  const normalize = value => typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
  const a = normalize(first);
  const b = normalize(second);
  if (a && b && a !== b) throw new Error('PocketBase URL settings conflict. Configure both public URL variables to the same database.');
  const value = a || b;
  return value && !value.includes('pinkmilk.pockethost.io') ? value : '';
}
