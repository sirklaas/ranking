import { isJefRehearsal } from './rehearsal.mjs';
/** Select an exact or unambiguous session ID; never guess for an invalid code. */
export function findSessionForCode(sessions, code) {
  if (!Array.isArray(sessions) || sessions.length === 0) return null;
  if (!code) return sessions.find(session => !isJefRehearsal(session)) || null;
  const exact = sessions.find(session => session.id === code);
  if (exact) return exact;
  const matching = sessions.filter(session => typeof session.id === 'string' && session.id.startsWith(code));
  return matching.length === 1 ? matching[0] : null;
}
