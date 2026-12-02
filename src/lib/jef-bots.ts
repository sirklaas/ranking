export const MAX_JEFS = 24;
export type Jef = { index: number; name: string; team: number };

export function makeJefs(count: number, teams: number): Jef[] {
  if (!Number.isInteger(count) || count < 2 || count > MAX_JEFS ||
      !Number.isInteger(teams) || teams < 1 || teams > 6 || count < teams * 2) {
    throw new Error('Kies 2–24 Jefs, 1–6 teams en minimaal 2 Jefs per team.');
  }
  return Array.from({ length: count }, (_, i) => {
    const team = i % teams + 1;
    return { index: i + 1, team, name: `${String(team).padStart(3, '0')} Jef ${String(i + 1).padStart(2, '0')}` };
  });
}
export function jefRandom(seed: string): number {
  let value = 2166136261;
  for (const character of seed) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return (value >>> 0) / 4294967296;
}

export type JefPhoneMemory = { turn?: string; seenAt?: number; lastActionAt?: number; actions?: Set<string> };
export type RankingPhoneState = { sessionId: string; fase: string; phase: string; playerName: string; team: string; turn: string };

/** Drive actual phone controls. No API calls, storage shortcuts or direct state mutations. */
export function driveJefPhone(doc: Document, sessionId: string, jef: Jef, memory: JefPhoneMemory, now = Date.now()): string | null {
  const raw = doc.querySelector<HTMLElement>('[data-ranking-phone]')?.dataset.rankingPhone;
  if (!raw) return null;
  const state = JSON.parse(raw) as RankingPhoneState;
  const cleanName = (name: string) => name.replace(/^\d{3}\s/, '');
  if (state.sessionId !== sessionId) return null;
  const turn = `${state.fase}:${state.phase}:${state.turn}`;
  if (memory.turn !== turn) Object.assign(memory, { turn, seenAt: now, actions: new Set<string>() });
  const available = (selector: string) => Array.from(doc.querySelectorAll<HTMLElement>(selector)).filter(el => {
    const style = doc.defaultView?.getComputedStyle(el);
    return !el.matches(':disabled') && el.getClientRects().length > 0 && style?.visibility !== 'hidden' && style?.display !== 'none' && style?.pointerEvents !== 'none';
  });
  // Promptly dismiss the 4G/5G mobile data welcome screen after a brief human-like 350ms pause
  if (now - (memory.seenAt ?? now) >= 350 && now - (memory.lastActionAt ?? 0) >= 350) {
    const welcomeBtn = available('[data-jef-action="mobile-data-continue"]').filter(
      el => el.dataset?.jefAction === 'mobile-data-continue'
    );
    if (welcomeBtn.length > 0) {
      welcomeBtn[0].click();
      memory.lastActionAt = now;
      return `${jef.name.replace(/^\d+ /, '')}: startscherm 4G/5G bevestigd`;
    }
  }
  const delay = 800 + jefRandom(`${jef.index}:${turn}`) * 5200;
  if (now - (memory.seenAt ?? now) < delay || now - (memory.lastActionAt ?? 0) < 800) return null;
  const click = (key: string, elements: HTMLElement[], choose = 0) => {
    if (memory.actions?.has(key) || !elements.length) return null;
    const element = elements[choose % elements.length];
    element.click();
    memory.actions?.add(key);
    memory.lastActionAt = now;
    return `${jef.name.replace(/^\d+ /, '')}: ${key}`;
  };
  // Always retry failed votes if a retry button is surfaced (never stick on false optimistic success)
  const retryBtn = available('[data-jef-action="vote-retry"]').filter(
    el => el.dataset?.jefAction === 'vote-retry'
  );
  if (retryBtn.length > 0) {
    retryBtn[0].click();
    memory.lastActionAt = now;
    return `${jef.name.replace(/^\d+ /, '')}: stem opnieuw verstuurd`;
  }
  if (!state.playerName && state.fase.startsWith('01/')) {
    if (state.phase === 'team') {
      if (state.team !== String(jef.team)) return click('kiest team', available(`[data-jef-team="${jef.team}"]`));
      return click('bevestigt team', available('[data-jef-action="team-confirm"]'));
    }
    const names = available('[data-jef-name]').filter(el => cleanName(el.dataset.jefName || '') === cleanName(jef.name));
    return click('kiest eigen naam', names);
  }
  if (!state.playerName || cleanName(state.playerName) !== cleanName(jef.name)) return null;
  const choiceIndex = Math.floor(jefRandom(`${turn}:choice:${jef.index}`) * 10000);
  if (state.fase === '01/07') return click('kiest teamleider', available('[data-jef-leader]'), choiceIndex);
  if (state.fase.startsWith('07/')) return click('stemt zitten / staan', available('[data-jef-vote]'), choiceIndex);
  if (state.fase.startsWith('10/') || state.fase.startsWith('17/')) {
    return click('kiest een speler', available('label').filter(el => el.querySelector('input[name="top3vote"], input[name="top10vote"]')), choiceIndex);
  }
  if (state.fase.startsWith('13/')) {
    if (memory.actions?.has('kiest eigenschap')) {
      const confirmed = click('bevestigt eigenschap', available('[data-jef-action="trait-confirm"]'));
      if (confirmed) return confirmed;
    } else {
      const selected = click('kiest eigenschap', available('[data-jef-trait]'), choiceIndex);
      if (selected) return selected;
    }
    return click('toont eigenschap', available('[data-jef-action="trait-reveal"]'));
  }
  return null; // Trailers, physical assignments and finale follow the presenter.
}
