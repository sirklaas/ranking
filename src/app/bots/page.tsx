'use client';

import { useEffect, useRef, useState } from 'react';
import { driveJefPhone, MAX_JEFS, type Jef, type JefPhoneMemory } from '@/lib/jef-bots';
import { listShowPacks, showIdFromHeadings } from '../../../rankingengine/packs';
import type { RankingSession } from '@/types';

function JefPhone({ bot, sessionId, running }: { bot: Jef; sessionId: string; running: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const memory = useRef<JefPhoneMemory>({});
  const [scale, setScale] = useState(0.65);
  const [status, setStatus] = useState('Wacht op de presentator');
  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 390));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      try {
        const doc = frame.current?.contentDocument;
        if (!doc) return;
        const action = driveJefPhone(doc, sessionId, bot, memory.current);
        if (action) setStatus(action);
      } catch { setStatus('Telefoon niet beschikbaar'); }
    }, 250);
    return () => window.clearInterval(timer);
  }, [running, sessionId, bot]);
  return <article className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
    <header className="flex items-center justify-between p-3"><strong>🤖 {bot.name.replace(/^\d+ /, '')}</strong><span className="text-sm text-slate-400">Team {bot.team}</span></header>
    <div ref={viewport} className="relative overflow-hidden bg-black" style={{ height: 780 * scale }}>
      <iframe ref={frame} title={`${bot.name} telefoon`} src={`/player?code=${encodeURIComponent(sessionId)}&slot=jef_${sessionId}_${bot.index}`}
        style={{ width: 390, height: 780, transform: `scale(${scale})`, transformOrigin: 'top left', border: 0 }} />
    </div>
    <p role="status" className="min-h-14 p-3 text-xs text-slate-300">{running ? status : 'Gepauzeerd'}</p>
  </article>;
}

export default function BotsPage() {
  const [count, setCount] = useState(6);
  const [teams, setTeams] = useState(3);
  const [variant, setVariant] = useState('standard');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [session, setSession] = useState<RankingSession | null>(null);
  const [bots, setBots] = useState<Jef[]>([]);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('session');
    const template = params.get('template');
    setTemplateId(template);
    (async () => {
      try {
        if (id) {
          const response = await fetch(`/api/bots?session=${encodeURIComponent(id)}`);
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          if (!cancelled) { setSession(data.session); setBots(data.bots); }
        } else if (template) {
          const response = await fetch(`/api/session-state?id=${encodeURIComponent(template)}`);
          if (!response.ok) throw new Error('Voorbeeldsessie niet gevonden.');
          const data = await response.json();
          if (!cancelled) setVariant(showIdFromHeadings(data.session.headings));
        }
      } catch (error) { if (!cancelled) setMessage((error as Error).message); }
      finally { if (!cancelled) setBusy(false); }
    })();
    return () => { cancelled = true; };
  }, []);

  async function createRehearsal() {
    setBusy(true); setMessage('Repetitie maken…'); setRunning(false);
    try {
      const response = await fetch('/api/bots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ count, teams, variant, templateId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSession(data.session); setBots(data.bots); setMessage('Repetitie klaar. Open de presentator en zet de Jefs aan.');
      window.history.replaceState(null, '', `/bots?session=${encodeURIComponent(data.session.id)}`);
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
    <header className="mx-auto mb-6 max-w-screen-2xl">
      <a href="/presenter" className="text-sm text-slate-400 hover:text-white">← Presenter</a>
      <h1 className="mt-4 text-3xl font-bold">🤖 Jefs spelen Ranking</h1>
      <p className="mt-2 max-w-3xl text-slate-300">Repetitie met echte spelerstelefoons. De Jefs kiezen hun team en naam, stemmen en kiezen eigenschappen zodra de presentator de ronde opent.</p>
      <p className="mt-2 text-sm text-slate-400">Elke repetitie heeft een eigen sessie. Fysieke opdrachten en de finale bestuur je zelf. Houd dit scherm open tijdens de repetitie.</p>
    </header>
    {!session ? <section className="mx-auto max-w-screen-2xl rounded-2xl border border-slate-700 bg-slate-900 p-6">
      <h2 className="mb-4 text-xl font-semibold">Nieuwe repetitie</h2>
      <div className="flex flex-wrap items-end gap-4">
        <label className="grid gap-2">Show<select value={variant} onChange={event => setVariant(event.target.value)} disabled={busy} className="rounded-lg bg-slate-800 p-3">{listShowPacks().map(pack => <option key={pack.id} value={pack.id}>{pack.name}</option>)}</select></label>
        <label className="grid gap-2">Jefs<input type="number" min={2} max={MAX_JEFS} value={count} onChange={event => setCount(Number(event.target.value))} className="w-24 rounded-lg bg-slate-800 p-3" /></label>
        <label className="grid gap-2">Teams<input type="number" min={1} max={6} value={teams} onChange={event => setTeams(Number(event.target.value))} className="w-24 rounded-lg bg-slate-800 p-3" /></label>
        <button onClick={createRehearsal} disabled={busy} className="rounded-lg bg-indigo-600 px-5 py-3 font-bold disabled:opacity-50">Maak repetitie</button>
      </div>
      <p className="mt-3 text-sm text-slate-400">2–24 Jefs · minimaal 2 per team</p>
    </section> : <section className="mx-auto mb-6 flex max-w-screen-2xl flex-wrap items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-5">
      <div className="mr-auto"><h2 className="font-bold">{session.showname}</h2><p className="text-sm text-slate-400">{bots.length} Jefs · {session.nr_teams} teams · {session.id}</p></div>
      <a href={`/presenter?view=game&session=${encodeURIComponent(session.id)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-700 px-4 py-3">Open Presenter</a>
      <a href={`/display?session=${encodeURIComponent(session.id)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-700 px-4 py-3">Open Display</a>
      <button onClick={() => setRunning(value => !value)} aria-pressed={running} className={`rounded-lg px-5 py-3 font-bold ${running ? 'bg-red-600' : 'bg-emerald-600'}`}>{running ? 'Stop Jefs' : 'JEFS SPELEN NU!'}</button>
      <a href="/bots" className="px-3 py-2 text-sm text-slate-300">Nieuwe repetitie</a>
    </section>}
    <p role="status" className="mx-auto my-4 max-w-screen-2xl text-sm text-amber-200">{message}</p>
    <div className="mx-auto grid max-w-screen-2xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {session && bots.map(bot => <JefPhone key={`${session.id}:${bot.index}`} bot={bot} sessionId={session.id} running={running} />)}
    </div>
  </main>;
}
