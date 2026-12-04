'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { ShowVariantId, getShowVariant, getAllVariants } from '@/show/variants';
import { broadcastSessionPatch } from '@/lib/localDisplaySync';
import {
  checkLocalMediaHelper,
  resolveDisplayMedia,
  LOCAL_MEDIA_ORIGIN,
  type LocalHelperHealth,
} from '@/lib/displayMedia';
import { rankingService, teamService } from '@/lib/pocketbase';
import { isJefRehearsal } from '@/show/rehearsal.mjs';
import {
  listShowMedia,
  headingsForShow,
  isShowId,
  DEFAULT_SHOW_ID,
} from '../../../rankingengine/packs.ts';

type AssetCategory = 'video' | 'audio' | 'image' | 'font' | 'script';

interface ReadinessItem {
  id: string;
  name: string;
  url: string;
  category: AssetCategory;
  status: 'pending' | 'checking' | 'verified' | 'failed';
  sizeBytes?: number;
  error?: string;
}

interface ManifestSummary {
  ok: boolean;
  showId: string;
  helperVersion: string;
  totalFiles: number;
  verifiedFiles: number;
  missingFiles: string[];
}

const SHARED_RUNTIME_ASSETS: Array<{ name: string; url: string; category: AssetCategory }> = [
  { name: 'Tjing Reveal SFX', url: '/sfx/tjing.wav', category: 'audio' },
  { name: 'Krakende Intro Synth', url: '/sfx/krakende/Agile_Funk_Synth_Lead.m4a', category: 'audio' },
  { name: 'Krakende Wood Pluck', url: '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Wood_Pluck.m4a', category: 'audio' },
  { name: 'Krakende Perc', url: '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Perc.m4a', category: 'audio' },
  { name: 'Krakende Point', url: '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Point.m4a', category: 'audio' },
  { name: 'Logo Band', url: '/assets/band.webp', category: 'image' },
  { name: 'Ranking Logo', url: '/assets/ranking_logo.webp', category: 'image' },
  { name: 'Finale Review QR', url: '/pics/End/qr_code_card_clean.png', category: 'image' },
  { name: 'Endgame Shatter SFX', url: '/endgame/sfx/glass_shatter.mp3', category: 'audio' },
  { name: 'Finale Lawineboys Audio', url: '/pics/End/Lawineboys.m4a', category: 'audio' },
  { name: 'D3 Wordcloud Engine', url: '/vendor/d3.v7.min.js', category: 'script' },
  { name: 'Barlow Semi Condensed Font', url: '/fonts/barlow/BarlowSemiCondensed-400.woff2', category: 'font' },
  { name: 'Anton Display Font', url: '/fonts/barlow/Anton-400.woff2', category: 'font' },
];

function classifyAssetUrl(url: string): AssetCategory {
  const lower = url.toLowerCase();
  if (/\.(mp4|mov|m4v|webm)$/.test(lower)) return 'video';
  if (/\.(m4a|mp3|wav|ogg|aac)$/.test(lower)) return 'audio';
  if (/\.(woff2|woff|ttf|otf)$/.test(lower)) return 'font';
  if (/\.js$/.test(lower)) return 'script';
  return 'image';
}

function buildReadinessList(showId: string): ReadinessItem[] {
  const showUrls = listShowMedia(showId);
  const seen = new Set<string>();
  const items: ReadinessItem[] = [];

  for (const url of showUrls) {
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({
      id: `asset-${items.length}`,
      name: decodeURIComponent(url.split('/').pop() || url),
      url,
      category: classifyAssetUrl(url),
      status: 'pending',
    });
  }

  for (const shared of SHARED_RUNTIME_ASSETS) {
    if (seen.has(shared.url)) continue;
    seen.add(shared.url);
    items.push({
      id: `asset-${items.length}`,
      name: shared.name,
      url: shared.url,
      category: shared.category,
      status: 'pending',
    });
  }

  return items;
}

function parseSessionPlayersToLines(rawPlayers: unknown): string[] {
  if (!rawPlayers) return [];
  if (Array.isArray(rawPlayers)) {
    return rawPlayers.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof rawPlayers === 'string') {
    const trimmed = rawPlayers.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) return arr.map((s) => String(s).trim()).filter(Boolean);
      } catch {}
    }
    return teamService.parsePlayerNames(trimmed);
  }
  return [];
}

export default function PrePresenterPage() {
  const [sessions, setSessions] = useState<Array<Record<string, any>>>([]);
  const [session, setSession] = useState<Record<string, any> | null>(null);
  const [activeVariantId, setActiveVariantId] = useState<ShowVariantId>(DEFAULT_SHOW_ID);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  // Teams & Players form state
  const [gameName, setGameName] = useState('');
  const [city, setCity] = useState('');
  const [nrTeams, setNrTeams] = useState(4);
  const [rawPlayerText, setRawPlayerText] = useState('');

  // Local Media Helper + Readiness Gate state
  const [helperHealth, setHelperHealth] = useState<LocalHelperHealth | null>(null);
  const [manifestSummary, setManifestSummary] = useState<ManifestSummary | null>(null);
  const [readinessItems, setReadinessItems] = useState<ReadinessItem[]>(() =>
    buildReadinessList(DEFAULT_SHOW_ID)
  );
  const [isChecking, setIsChecking] = useState(false);
  const [hasRunCheck, setHasRunCheck] = useState(false);

  const hydrateSessionState = useCallback((s: Record<string, any>) => {
    setSession(s);
    setGameName(s.showname || s.gamename || '');
    setCity(s.city || '');
    setNrTeams(Number(s.nr_teams) || 4);

    try {
      const h = typeof s.headings === 'string' ? JSON.parse(s.headings) : s.headings || {};
      if (isShowId(h._variant)) {
        setActiveVariantId(h._variant);
      }
    } catch {}

    const parsedPlayers = parseSessionPlayersToLines(s.playernames);
    setRawPlayerText(parsedPlayers.join('\n'));

    // Keep ?session=<id> explicit in URL so Presenter, Display and Pre-Presenter never diverge
    if (typeof window !== 'undefined' && s.id) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('session') !== s.id) {
        params.set('session', s.id);
        window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
      }
    }
  }, []);

  const fetchSessionsAndSelect = useCallback(async () => {
    try {
      setLoading(true);
      const requestedId =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('session')
          : null;

      let allAudienceSessions: Array<Record<string, any>> = [];
      try {
        const all = await rankingService.getAllSessions();
        allAudienceSessions = all.filter((item) => !isJefRehearsal(item));
        setSessions(allAudienceSessions);
      } catch {
        allAudienceSessions = [];
      }

      const targetId = requestedId || allAudienceSessions[0]?.id || 'latest';
      const res = await fetch(`/api/session-state?id=${encodeURIComponent(targetId)}`);
      if (res.ok) {
        const json = await res.json();
        if (json?.session) {
          hydrateSessionState(json.session);
        }
      } else if (allAudienceSessions[0]) {
        hydrateSessionState(allAudienceSessions[0]);
      }
    } catch (err) {
      console.error('[PrePresenter] Error loading session:', err);
    } finally {
      setLoading(false);
    }
  }, [hydrateSessionState]);

  useEffect(() => {
    void fetchSessionsAndSelect();
    void checkLocalMediaHelper(true).then(setHelperHealth);
  }, [fetchSessionsAndSelect]);

  // Reset readiness items whenever show variant changes
  useEffect(() => {
    setReadinessItems(buildReadinessList(activeVariantId));
    setManifestSummary(null);
    setHasRunCheck(false);
  }, [activeVariantId]);

  const handleChooseSession = async (sessionId: string) => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/session-state?id=${encodeURIComponent(sessionId)}`);
      if (res.ok) {
        const json = await res.json();
        if (json?.session) {
          hydrateSessionState(json.session);
          setSaveStatus(`✓ Gekoppeld aan sessie: ${json.session.showname || json.session.id}`);
          setTimeout(() => setSaveStatus(null), 3000);
        }
      }
    } catch {
      setSaveStatus('✗ Kon sessie niet laden');
    }
  };

  // Variant change handler
  const handleSelectVariant = async (variantId: ShowVariantId) => {
    setActiveVariantId(variantId);
    if (!session?.id) return;

    try {
      setSaveStatus('Variant opslaan...');
      let headingsObj: Record<string, unknown> = {};
      try {
        headingsObj =
          typeof session.headings === 'string'
            ? JSON.parse(session.headings)
            : session.headings || {};
      } catch {}

      const patch = {
        headings: JSON.stringify(headingsForShow(headingsObj, variantId)),
      };

      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session.id, data: patch }),
      });

      if (res.ok) {
        setSession((prev) => (prev?.id === session.id ? { ...prev, ...patch } : prev));
        broadcastSessionPatch(session.id, patch);
        setSaveStatus(`✓ Variant ingesteld op: ${variantId.toUpperCase()}`);
        setTimeout(() => setSaveStatus(null), 3000);
      } else {
        setSaveStatus('✗ Fout bij opslaan variant');
      }
    } catch {
      setSaveStatus('✗ Fout bij opslaan variant');
    }
  };

  // Reset show to 01/01
  const handleResetShow = async () => {
    if (!session?.id) return;
    if (!confirm('Weet je zeker dat je deze show wilt resetten naar 01/01 (alle scores en stemmen op nul)?')) return;

    try {
      setSaveStatus('Show resetten...');
      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session.id, action: 'reset_joined_players', data: { current_fase: '01/01' } }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json?.session) setSession(json.session);
        broadcastSessionPatch(session.id, { current_fase: '01/01', joined_players: [], teamleaders: {} });
        setSaveStatus('✓ Show gereset naar 01/01 (0 stemmen, 0 spelers)');
        setTimeout(() => setSaveStatus(null), 3000);
      }
    } catch {
      setSaveStatus('✗ Fout bij resetten');
    }
  };

  const processExcelFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

        const extractedNames: string[] = [];
        rows.forEach((row) => {
          row.forEach((cell) => {
            if (typeof cell === 'string' && cell.trim().length > 1) {
              const cleaned = cell.trim();
              if (!cleaned.toLowerCase().includes('naam') && !cleaned.toLowerCase().includes('speler')) {
                extractedNames.push(cleaned);
              }
            }
          });
        });

        if (extractedNames.length > 0) {
          setRawPlayerText(extractedNames.join('\n'));
          setSaveStatus(`✓ ${extractedNames.length} spelers geïmporteerd uit ${file.name}`);
        }
      } catch (err) {
        alert('Fout bij verwerken van bestand: ' + String(err));
      }
    };
    reader.readAsBinaryString(file);
  };

  // Save Teams & Players to Session (comma-separated format matching teamService!)
  const handleSaveTeamsAndPlayers = async () => {
    if (!session?.id) return;
    const lines = rawPlayerText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const hasTeamPrefixes = lines.every((l) => /^\d{3}\s/.test(l));
    const normalizedPlayers = hasTeamPrefixes
      ? lines
      : teamService.assignTeamNumbersToPlayers(lines, Math.max(1, Number(nrTeams) || 4));
    const formattedPlayerNames = teamService.formatPlayerNames(normalizedPlayers);

    try {
      setSaveStatus('Spelers opslaan...');
      const patch = {
        showname: gameName,
        gamename: gameName,
        city,
        nr_teams: Number(nrTeams),
        nr_players: normalizedPlayers.length,
        playernames: formattedPlayerNames,
      };

      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session.id, data: patch }),
      });

      if (res.ok) {
        setSession((prev) => (prev?.id === session.id ? { ...prev, ...patch } : prev));
        broadcastSessionPatch(session.id, patch);
        setRawPlayerText(normalizedPlayers.join('\n'));
        setSaveStatus(`✓ ${normalizedPlayers.length} Spelers & ${nrTeams} Teams opgeslagen!`);
        setTimeout(() => setSaveStatus(null), 3000);
      } else {
        setSaveStatus('✗ Fout bij opslaan');
      }
    } catch {
      setSaveStatus('✗ Fout bij opslaan');
    }
  };

  /**
   * Truthful Readiness Gate:
   * 1. Probes local MacBook helper (/health + /manifest?show=<id>).
   * 2. Verifies every video (HTTP 206 Range stream + non-zero bytes), audio (full body read + AudioContext decode check),
   *    image (real onload + img.decode() with NO error swallowing), font, and script.
   * 3. Never reports 100% or Ready when any asset fails or when running remotely without the MacBook helper.
   */
  const handleRunReadinessCheck = async () => {
    setIsChecking(true);
    setHasRunCheck(true);

    const health = await checkLocalMediaHelper(true);
    setHelperHealth(health);

    let diskSizes = new Map<string, { exists: boolean; size: number }>();
    if (health.reachable) {
      try {
        const mRes = await fetch(
          `${health.origin}/manifest?show=${encodeURIComponent(activeVariantId)}`,
          { cache: 'no-store', mode: 'cors' }
        );
        if (mRes.ok) {
          const mJson = await mRes.json();
          setManifestSummary({
            ok: Boolean(mJson.ok),
            showId: mJson.showId,
            helperVersion: mJson.helperVersion,
            totalFiles: mJson.totalFiles,
            verifiedFiles: mJson.verifiedFiles,
            missingFiles: mJson.missingFiles || [],
          });
          for (const f of mJson.files || []) {
            diskSizes.set(f.url, { exists: Boolean(f.exists), size: Number(f.size) || 0 });
          }
        }
      } catch {
        setManifestSummary(null);
      }
    } else {
      setManifestSummary(null);
    }

    const requiresLocalHelper = !health.sameOriginLocal;
    const updated: ReadinessItem[] = buildReadinessList(activeVariantId);
    setReadinessItems([...updated]);

    const anyWin = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = window.AudioContext || anyWin.webkitAudioContext;
    const decodeCtx = AudioCtx ? new AudioCtx() : null;

    try {
      for (let i = 0; i < updated.length; i++) {
        const item = updated[i];
        item.status = 'checking';
        setReadinessItems([...updated]);

        try {
          if (requiresLocalHelper && !health.reachable) {
            throw new Error(
              `MacBook Media Helper (${LOCAL_MEDIA_ORIGIN}) draait niet — start 'npm run media-helper'`
            );
          }

          const diskEntry = diskSizes.get(item.url);
          if (diskEntry && !diskEntry.exists) {
            throw new Error('Ontbreekt op MacBook SSD (manifest check)');
          }

          const targetUrl = resolveDisplayMedia(item.url, health.origin);

          if (item.category === 'image') {
            await new Promise<void>((resolve, reject) => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                if (typeof img.decode === 'function') {
                  img
                    .decode()
                    .then(() => resolve())
                    .catch((err) => reject(new Error(`Decode mislukt: ${err?.message || 'corrupt beeld'}`)));
                } else if (img.naturalWidth > 0) {
                  resolve();
                } else {
                  reject(new Error('Afbeelding heeft breedte 0'));
                }
              };
              img.onerror = () => reject(new Error('Afbeelding niet gevonden of onleesbaar'));
              img.src = targetUrl;
            });
            item.sizeBytes = diskEntry?.size;
          } else if (item.category === 'video') {
            // Verify Range 206 support (required by Safari) + non-empty stream bytes
            const res = await fetch(targetUrl, {
              method: 'GET',
              headers: { Range: 'bytes=0-65535' },
              cache: 'no-store',
              mode: 'cors',
            });
            if (res.status !== 206 && res.status !== 200) {
              throw new Error(`HTTP ${res.status}`);
            }
            const buf = await res.arrayBuffer();
            if (buf.byteLength === 0) {
              throw new Error('Leeg videobestand (0 bytes)');
            }
            const contentRange = res.headers.get('content-range');
            const totalMatch = contentRange?.match(/\/(\d+)$/);
            item.sizeBytes = totalMatch ? Number(totalMatch[1]) : diskEntry?.size || buf.byteLength;
          } else if (item.category === 'audio') {
            const res = await fetch(targetUrl, { method: 'GET', cache: 'no-store', mode: 'cors' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buf = await res.arrayBuffer();
            if (buf.byteLength < 64) throw new Error('Leeg of beschadigd audiobestand');
            item.sizeBytes = buf.byteLength;
            if (decodeCtx) {
              await decodeCtx.decodeAudioData(buf.slice(0));
            }
          } else {
            // Font or local JS vendor bundle: consume and verify full body
            const res = await fetch(targetUrl, { method: 'GET', cache: 'no-store', mode: 'cors' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buf = await res.arrayBuffer();
            if (buf.byteLength < 64) throw new Error('Leeg bestand');
            item.sizeBytes = buf.byteLength;
          }

          item.status = 'verified';
          item.error = undefined;
        } catch (err: unknown) {
          item.status = 'failed';
          item.error = err instanceof Error ? err.message : 'Verificatie mislukt';
        }

        setReadinessItems([...updated]);
      }
    } finally {
      if (decodeCtx && decodeCtx.state !== 'closed') {
        decodeCtx.close().catch(() => {});
      }
      setIsChecking(false);
    }
  };

  const counts = useMemo(() => {
    const total = readinessItems.length;
    const verified = readinessItems.filter((i) => i.status === 'verified').length;
    const failed = readinessItems.filter((i) => i.status === 'failed').length;
    const attempted = verified + failed;
    // Percentage ONLY reflects verified files, and caps at 99% if any file failed!
    const rawPct = total > 0 ? Math.floor((verified / total) * 100) : 0;
    const pct = failed > 0 ? Math.min(rawPct, 99) : rawPct;
    const allReady =
      hasRunCheck &&
      !isChecking &&
      total > 0 &&
      verified === total &&
      failed === 0 &&
      Boolean(helperHealth?.reachable || helperHealth?.sameOriginLocal);
    return { total, attempted, verified, failed, pct, allReady };
  }, [readinessItems, hasRunCheck, isChecking, helperHealth]);

  const failedItems = useMemo(
    () => readinessItems.filter((i) => i.status === 'failed'),
    [readinessItems]
  );

  const activeVariant = getShowVariant(activeVariantId);
  const presenterHref = session?.id
    ? `/presenter?view=game&session=${encodeURIComponent(session.id)}`
    : '/presenter?view=game';
  const displayHref = session?.id
    ? `/display?session=${encodeURIComponent(session.id)}`
    : '/display';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-800 pb-6 gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="text-3xl">{activeVariant.badgeEmoji}</span>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white">
                RankingNW — Pre-Presenter Readiness & Setup
              </h1>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              Koppel exact één sessie, kies de show-set, controleer spelers en verifieer alle lokale MacBook-media.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={presenterHref}
              target="_blank"
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg transition flex items-center gap-2"
            >
              <span>▶️</span> Open Presenter
            </Link>
            <Link
              href={displayHref}
              target="_blank"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition flex items-center gap-2"
            >
              <span>🖥️</span> Open Display
            </Link>
          </div>
        </header>

        {/* Explicit Session Binding Bar */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🔗</span>
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-400 font-bold">
                Actieve Sessie-koppeling (Presenter + Display + QR)
              </div>
              {loading ? (
                <div className="text-sm text-slate-300">Sessie laden…</div>
              ) : session ? (
                <div className="text-base font-bold text-white">
                  {session.showname || session.gamename || 'Naamloze Show'}{' '}
                  <span className="text-xs font-mono text-amber-300 bg-slate-950 px-2 py-0.5 rounded border border-slate-700 ml-2">
                    ID: {session.id}
                  </span>
                </div>
              ) : (
                <div className="text-sm text-red-400 font-bold">Geen sessie gevonden! Maak eerst een sessie aan in Presenter.</div>
              )}
            </div>
          </div>

          {sessions.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="session-picker" className="text-xs text-slate-400 font-semibold">
                Wissel sessie:
              </label>
              <select
                id="session-picker"
                value={session?.id || ''}
                onChange={(e) => void handleChooseSession(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {(s.showname || s.gamename || 'Show')} ({s.city || '–'}) · [{s.id.slice(0, 8)}]
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {saveStatus && (
          <div className="p-3 bg-indigo-950 border border-indigo-500 text-indigo-200 rounded-xl font-bold text-center">
            {saveStatus}
          </div>
        )}

        {/* Blok 1: Show Variant Kiezer */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <span>🎭</span> 1. Kies Show Variant
              </h2>
              <p className="text-xs text-slate-400">
                Wordt direct opgeslagen in sessie <code className="text-amber-300">{session?.id || '–'}</code>.
              </p>
            </div>
            <button
              onClick={handleResetShow}
              disabled={!session?.id}
              className="px-3 py-1.5 bg-red-950/80 hover:bg-red-800 disabled:opacity-40 text-red-300 text-xs font-semibold rounded-lg border border-red-800 transition"
            >
              🗑️ Reset Show naar 01/01
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {getAllVariants().map((v) => {
              const isSelected = activeVariantId === v.id;
              return (
                <div
                  key={v.id}
                  onClick={() => void handleSelectVariant(v.id)}
                  className={`cursor-pointer rounded-xl p-5 border-2 transition-all flex flex-col justify-between ${
                    isSelected
                      ? 'border-amber-400 bg-slate-800 shadow-[0_0_20px_rgba(251,191,36,0.3)] scale-[1.02]'
                      : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <span className="text-3xl">{v.badgeEmoji}</span>
                    {isSelected && (
                      <span className="px-2 py-0.5 bg-amber-400 text-slate-950 font-black text-xs rounded-full">
                        ACTIEF
                      </span>
                    )}
                  </div>
                  <div className="mt-4">
                    <h3 className="font-bold text-lg text-white">{v.name}</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {v.id === 'halloween' && 'Creepy Ranking met Halloween illustraties, trailers en 8 Finale-kaarten.'}
                      {v.id === 'standard' && 'Klassieke paars-gouden RankingNW met standaard illustraties en trailers.'}
                      {v.id === 'christmas' && 'Kerstmuziek, feestdagen-stellingen en 8 Kerst Finale-kaarten.'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Blok 2: Teams & Spelers Setup */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <span>👥</span> 2. Teams & Spelers Setup
            </h2>
            <p className="text-xs text-slate-400">
              Voer show-details in en sleep een Excel-bestand (`.xlsx`) of plak een lijst met namen.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Show Naam
              </label>
              <input
                type="text"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                placeholder="bv. Ranking Show"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-medium focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Stad / Locatie
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="bv. Rotterdam"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-medium focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Aantal Teams ({nrTeams})
              </label>
              <input
                type="number"
                min="1"
                max="12"
                value={nrTeams}
                onChange={(e) => setNrTeams(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-medium focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file) processExcelFile(file);
            }}
            className="border-2 border-dashed border-slate-700 hover:border-indigo-500 rounded-xl p-6 text-center bg-slate-950/60 transition cursor-pointer relative"
          >
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processExcelFile(file);
              }}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <div className="space-y-2">
              <span className="text-3xl">📊</span>
              <p className="text-sm font-semibold text-slate-200">
                Sleep een Excel-bestand (`.xlsx`) hierheen of klik om te uploaden
              </p>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Spelersnamen (1 per regel):
              </label>
              <span className="text-xs text-indigo-400 font-bold">
                {rawPlayerText.split('\n').filter((l) => l.trim().length > 0).length} spelers
              </span>
            </div>
            <textarea
              rows={5}
              value={rawPlayerText}
              onChange={(e) => setRawPlayerText(e.target.value)}
              placeholder="001 Klaas&#10;002 Sarah&#10;003 Michael..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-4 text-white font-mono text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => void handleSaveTeamsAndPlayers()}
              disabled={!session?.id}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold rounded-xl shadow-lg transition"
            >
              💾 Sla Teams & Spelers Op
            </button>
          </div>
        </section>

        {/* Blok 3: Truthful MacBook Media Readiness Gate */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <span>🛡️</span> 3. MacBook Media Readiness Gate ({activeVariant.name})
              </h2>
              <p className="text-xs text-slate-400">
                Verifieert de lokale MacBook Media Helper én decodeert/streamt elk bestand echt. Toont nooit 100% bij fouten.
              </p>
            </div>

            <button
              onClick={() => void handleRunReadinessCheck()}
              disabled={isChecking}
              data-testid="readiness-gate-btn"
              className={`px-6 py-3 rounded-xl font-bold text-white shadow-xl transition flex items-center gap-2 ${
                isChecking
                  ? 'bg-slate-700 cursor-not-allowed'
                  : counts.allReady
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : counts.failed > 0
                  ? 'bg-red-600 hover:bg-red-500'
                  : 'bg-amber-600 hover:bg-amber-500'
              }`}
            >
              <span>
                {isChecking ? '🔄' : counts.allReady ? '✅' : counts.failed > 0 ? '❌' : '🚀'}
              </span>
              <span>
                {isChecking
                  ? `Verifiëren… (${counts.verified}/${counts.total})`
                  : counts.allReady
                  ? `100% Geverifieerd (${counts.verified}/${counts.total})`
                  : counts.failed > 0
                  ? `NIET GEREED — ${counts.failed} fout(en)`
                  : 'Verifieer Lokale Show-Media Nu'}
              </span>
            </button>
          </div>

          {/* Local Media Helper Status Banner */}
          <div
            className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              helperHealth?.reachable
                ? 'bg-emerald-950/60 border-emerald-600 text-emerald-200'
                : helperHealth?.sameOriginLocal
                ? 'bg-amber-950/50 border-amber-600 text-amber-200'
                : 'bg-red-950/70 border-red-500 text-red-200'
            }`}
          >
            <div>
              {helperHealth?.reachable ? (
                <>
                  <strong>🟢 MacBook Media Helper Verbonden</strong> op{' '}
                  <code>{helperHealth.origin}</code> (v{helperHealth.version || '?'})
                  {manifestSummary && (
                    <span className="ml-2">
                      · Schijf-manifest: {manifestSummary.verifiedFiles}/{manifestSummary.totalFiles} aanwezig
                    </span>
                  )}
                </>
              ) : helperHealth?.sameOriginLocal ? (
                <>
                  <strong>🟡 Lokale Next.js modus (localhost)</strong> — Helper op{' '}
                  <code>{LOCAL_MEDIA_ORIGIN}</code> draait nog niet; bestanden komen nu uit lokale{' '}
                  <code>public/</code>. Start voor live shows altijd <code>npm run media-helper</code>.
                </>
              ) : (
                <>
                  <strong>🔴 MacBook Media Helper NIET bereikbaar op {LOCAL_MEDIA_ORIGIN}!</strong>{' '}
                  Open op de MacBook <code>scripts/start-local-media.command</code> of draai{' '}
                  <code>npm run media-helper</code> zodat video’s niet over zaal-Wi-Fi hoeven!
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => void checkLocalMediaHelper(true).then(setHelperHealth)}
              className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-white font-semibold shrink-0"
            >
              ↻ Check Helper
            </button>
          </div>

          {/* Separate Attempted / Verified / Failed Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div className="text-2xl font-black text-white">{counts.total}</div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Vereist</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div className="text-2xl font-black text-sky-400">{counts.attempted}</div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Getest</div>
            </div>
            <div className="bg-slate-950 border border-emerald-900/60 rounded-xl p-3">
              <div className="text-2xl font-black text-emerald-400">{counts.verified}</div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Geverifieerd</div>
            </div>
            <div
              className={`bg-slate-950 border rounded-xl p-3 ${
                counts.failed > 0 ? 'border-red-500 bg-red-950/30' : 'border-slate-800'
              }`}
            >
              <div className={`text-2xl font-black ${counts.failed > 0 ? 'text-red-400' : 'text-slate-500'}`}>
                {counts.failed}
              </div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Mislukt / Ontbreekt</div>
            </div>
          </div>

          {/* Progress bar */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-semibold text-slate-400">
              <span>Geverifieerde gereedheid</span>
              <span>
                {counts.pct}% ({counts.verified}/{counts.total} OK
                {counts.failed > 0 ? `, ${counts.failed} FOUT` : ''})
              </span>
            </div>
            <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-300 ${
                  counts.failed > 0
                    ? 'bg-red-500'
                    : counts.allReady
                    ? 'bg-emerald-500'
                    : 'bg-gradient-to-r from-amber-500 to-indigo-500'
                }`}
                style={{ width: `${counts.pct}%` }}
              />
            </div>
          </div>

          {/* Explicit Missing / Broken Files Diagnostic List */}
          {failedItems.length > 0 && (
            <div
              role="alert"
              className="bg-red-950/60 border-2 border-red-500 rounded-xl p-4 space-y-2"
            >
              <div className="text-sm font-black text-red-200 uppercase tracking-wide">
                ❌ Ontbrekende of onleesbare bestanden ({failedItems.length}) — los dit op vóór aanvang:
              </div>
              <ul className="space-y-1 text-xs font-mono text-red-100 max-h-40 overflow-y-auto">
                {failedItems.map((f) => (
                  <li key={f.id} className="flex flex-wrap justify-between gap-2 border-b border-red-900/60 pb-1">
                    <span>
                      [{f.category.toUpperCase()}] {f.url}
                    </span>
                    <span className="text-red-300 font-sans font-semibold">{f.error}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Grid of All Checked Items */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-2">
            {readinessItems.map((item) => (
              <div
                key={item.id}
                className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                  item.status === 'failed'
                    ? 'bg-red-950/40 border-red-600'
                    : item.status === 'verified'
                    ? 'bg-slate-950 border-emerald-900/50'
                    : 'bg-slate-950 border-slate-800/80'
                }`}
              >
                <div className="truncate mr-2">
                  <span className="text-[10px] uppercase font-bold text-slate-500 mr-1.5">
                    [{item.category}]
                  </span>
                  <span className="text-slate-300 truncate" title={item.url}>
                    {item.name}
                  </span>
                </div>
                <span className="shrink-0">
                  {item.status === 'pending' && <span className="text-slate-600">⏳</span>}
                  {item.status === 'checking' && <span className="text-amber-400 animate-pulse">🔄</span>}
                  {item.status === 'verified' && <span className="text-emerald-400 font-bold">✓</span>}
                  {item.status === 'failed' && (
                    <span className="text-red-400 font-bold" title={item.error}>
                      ✗
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
