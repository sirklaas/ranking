'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { SHOW_VARIANTS, ShowVariantId, getShowVariant, getAllVariants } from '@/show/variants';
import { broadcastSessionPatch } from '@/lib/localDisplaySync';

interface PreloadItem {
  id: string;
  name: string;
  url: string;
  category: 'video' | 'image' | 'audio';
  status: 'pending' | 'loading' | 'loaded' | 'error';
  error?: string;
}

const MEDIA_CATALOG = [
  // Intro & Zitten Video's
  { name: 'Ranking Naam Video', url: '/Halloween/Video/RankingNaam.mp4', category: 'video' },
  { name: 'Ranking Kreet Video', url: '/Halloween/Video/RankingKreet.mp4', category: 'video' },
  { name: 'Ranking Selfie Video', url: '/Halloween/Video/RankingSelfie.mp4', category: 'video' },
  { name: 'Ranking Superfoods Video', url: '/Halloween/Video/RankingSuperfoods.m4v', category: 'video' },
  { name: 'All-In Video', url: '/Halloween/Video/All-In.m4v', category: 'video' },
  { name: 'Ranking Drink Video', url: '/Halloween/Video/RankingDrink.m4v', category: 'video' },
  { name: 'Ranking Billen Video', url: '/Halloween/Video/RankingBillen.m4v', category: 'video' },
  { name: 'Ranking Flirt Video', url: '/Halloween/Video/RankingFlirt.m4v', category: 'video' },
  { name: 'Ranking Gat Video', url: '/Halloween/Video/RankingGat.m4v', category: 'video' },
  { name: 'Ranking Houseparty Video', url: '/Halloween/Video/RankingHouseparty.m4v', category: 'video' },
  { name: 'Ranking Kleding Video', url: '/Halloween/Video/RankingKleding.m4v', category: 'video' },
  { name: 'Ranking Collega Video', url: '/Halloween/Video/RankingCollega.m4v', category: 'video' },
  { name: 'Ranking Sauna Video', url: '/Halloween/Video/RankingSauna.m4v', category: 'video' },
  { name: 'Ranking Socials Video', url: '/Halloween/Video/RankingSocials.m4v', category: 'video' },

  // Trailers
  { name: 'Halloween Creepy Trailer', url: '/Halloween/Video/trailercreepy.m4v', category: 'video' },
  { name: 'Krakende Karakters Trailer', url: '/trailers/Trailers/KrakendeKarakters.mp4', category: 'video' },
  { name: 'Top 3 Trailer', url: '/trailers/Trailers/Top3.mp4', category: 'video' },
  { name: 'Top 10 Trailer', url: '/trailers/Trailers/Top10.mp4', category: 'video' },

  // Top 3 Illustraties
  { name: 'Dracula (Top 3)', url: '/Halloween/Images/Top3/dracula.webp', category: 'image' },
  { name: 'Frankenstein (Top 3)', url: '/Halloween/Images/Top3/frankenstein.webp', category: 'image' },
  { name: 'Zombie (Top 3)', url: '/Halloween/Images/Top3/zombie.webp', category: 'image' },
  { name: 'Witch (Top 3)', url: '/Halloween/Images/Top3/witch.webp', category: 'image' },
  { name: 'Mummy (Top 3)', url: '/Halloween/Images/Top3/mummy.webp', category: 'image' },
  { name: 'Skeleton (Top 3)', url: '/Halloween/Images/Top3/skeleton.webp', category: 'image' },
  { name: 'Werewolf (Top 3)', url: '/Halloween/Images/Top3/werewolf.webp', category: 'image' },
  { name: 'Ghost (Top 3)', url: '/Halloween/Images/Top3/ghost.webp', category: 'image' },
  { name: 'Sinister Man (Top 3)', url: '/Halloween/Images/Top3/sinister-man.webp', category: 'image' },

  // Top 10 Illustraties
  { name: 'Hannibal (Top 10)', url: '/Halloween/Images/Top10/hannibal.webp', category: 'image' },
  { name: 'Always Right (Top 10)', url: '/Halloween/Images/Top10/always-right.webp', category: 'image' },
  { name: 'Photoshoot (Top 10)', url: '/Halloween/Images/Top10/photoshoot.webp', category: 'image' },
  { name: '40 Days (Top 10)', url: '/Halloween/Images/Top10/40-days.webp', category: 'image' },
  { name: 'Trump Pumpkin (Top 10)', url: '/Halloween/Images/Top10/trump-pumpkin.webp', category: 'image' },
  { name: 'Inlaw (Top 10)', url: '/Halloween/Images/Top10/inlaw.webp', category: 'image' },
  { name: 'Selfie Monster (Top 10)', url: '/Halloween/Images/Top10/selfie-monster.webp', category: 'image' },
  { name: 'Socials Zombie (Top 10)', url: '/Halloween/Images/Top10/socials-zombie.webp', category: 'image' },
  { name: 'Speeding Ticket (Top 10)', url: '/Halloween/Images/Top10/speeding-ticket.webp', category: 'image' },
  { name: 'Temptation (Top 10)', url: '/Halloween/Images/Top10/temptation.webp', category: 'image' },

  // Finale Kaarten (WebP)
  { name: 'Betoverd (Finale)', url: '/Halloween/Images/Finale/betoverd.webp', category: 'image' },
  { name: 'Vrolijk (Finale)', url: '/Halloween/Images/Finale/vrolijk.webp', category: 'image' },
  { name: 'Ondeugend (Finale)', url: '/Halloween/Images/Finale/ondeugend.webp', category: 'image' },
  { name: 'Mystiek (Finale)', url: '/Halloween/Images/Finale/mystiek.webp', category: 'image' },
  { name: 'Gentle (Finale)', url: '/Halloween/Images/Finale/gentle.webp', category: 'image' },
  { name: 'Elegant (Finale)', url: '/Halloween/Images/Finale/elegant.webp', category: 'image' },
  { name: 'Wijs (Finale)', url: '/Halloween/Images/Finale/wijs.webp', category: 'image' },
  { name: 'Muzikaal (Finale)', url: '/Halloween/Images/Finale/muzikaal.webp', category: 'image' },

  // Finale Audio & SFX
  { name: 'Endcard Audio', url: '/endgame/endcard_audio.mp3', category: 'audio' },
  { name: 'Lawineboys Audio', url: '/endgame/Lawineboys.m4a', category: 'audio' },
  { name: 'Glass Shatter SFX', url: '/endgame/sfx/glass_shatter.mp3', category: 'audio' },
  { name: 'Star Buildup SFX', url: '/endgame/sfx/star_buildup.mp3', category: 'audio' },
  { name: 'Sub Bass Impact SFX', url: '/endgame/sfx/sub_bass_impact.mp3', category: 'audio' },
  { name: 'Sparkle Chime SFX', url: '/endgame/sfx/sparkle_chime.mp3', category: 'audio' },
  { name: 'Tjing Sound', url: '/sfx/tjing.wav', category: 'audio' },
] as const;

export default function PrePresenterPage() {
  const [session, setSession] = useState<any>(null);
  const [activeVariantId, setActiveVariantId] = useState<ShowVariantId>('halloween');
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  // Teams & Players form state
  const [gameName, setGameName] = useState('');
  const [city, setCity] = useState('');
  const [nrTeams, setNrTeams] = useState(4);
  const [rawPlayerText, setRawPlayerText] = useState('');
  const [playerList, setPlayerList] = useState<string[]>([]);

  // Preloader State
  const [preloadItems, setPreloadItems] = useState<PreloadItem[]>(
    MEDIA_CATALOG.map((m, idx) => ({ id: `m-${idx}`, ...m, status: 'pending' }))
  );
  const [isPreloading, setIsPreloading] = useState(false);
  const [preloadProgress, setPreloadProgress] = useState(0);

  // Load latest session
  const fetchSession = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/session-state?id=latest');
      if (res.ok) {
        const json = await res.json();
        if (json?.session) {
          const s = json.session;
          setSession(s);
          setGameName(s.gamename || '');
          setCity(s.city || '');
          setNrTeams(s.nr_teams || 4);

          // Detect variant
          try {
            const h = typeof s.headings === 'string' ? JSON.parse(s.headings) : s.headings || {};
            if (h._variant) {
              setActiveVariantId(h._variant as ShowVariantId);
            }
          } catch {}

          // Parse players
          try {
            const parsed = typeof s.playernames === 'string' ? JSON.parse(s.playernames) : s.playernames || [];
            if (Array.isArray(parsed)) {
              setPlayerList(parsed);
              setRawPlayerText(parsed.join('\n'));
            }
          } catch {}
        }
      }
    } catch (err) {
      console.error('[PrePresenter] Error loading session:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSession();
  }, [fetchSession]);

  // Variant change handler
  const handleSelectVariant = async (variantId: ShowVariantId) => {
    setActiveVariantId(variantId);
    if (!session?.id) return;

    try {
      setSaveStatus('Variant opslaan...');
      let headingsObj: any = {};
      try {
        headingsObj = typeof session.headings === 'string' ? JSON.parse(session.headings) : session.headings || {};
      } catch {}

      headingsObj._variant = variantId;

      const patch = {
        headings: JSON.stringify(headingsObj),
      };

      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session.id, data: patch }),
      });

      if (res.ok) {
        broadcastSessionPatch(session.id, patch);
        setSaveStatus(`✓ Variant ingesteld op: ${variantId.toUpperCase()}`);
        setTimeout(() => setSaveStatus(null), 3000);
      }
    } catch (err) {
      setSaveStatus('✗ Fout bij opslaan variant');
    }
  };

  // Reset show to 01/01
  const handleResetShow = async () => {
    if (!session?.id) return;
    if (!confirm('Weet je zeker dat je de show wilt resetten naar 01/01 (alle scores en stemmen op nul)?')) return;

    try {
      setSaveStatus('Show resetten...');
      const patch = {
        current_fase: '01/01',
        joined_players: [],
        teamleaders: {},
        top3_state: JSON.stringify({ currentFase: '10/01', currentQuestion: { questionIndex: 0, phase: 'voting', votes: [], results: [] } }),
        top10_state: JSON.stringify({ currentFase: '17/01', currentQuestion: { questionIndex: 0, phase: 'voting', votes: [], results: [] } }),
        endgame_state: { selectedCard: null, playbackState: 'trailer', usedCards: [], teamSelections: {} },
      };

      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session.id, data: patch }),
      });

      if (res.ok) {
        broadcastSessionPatch(session.id, patch);
        setSaveStatus('✓ Show gereset naar 01/01 (0 stemmen, 0 spelers)');
        setTimeout(() => setSaveStatus(null), 3000);
      }
    } catch {
      setSaveStatus('✗ Fout bij resetten');
    }
  };

  // Excel / CSV File Drop
  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) return;
    processExcelFile(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processExcelFile(file);
  };

  const processExcelFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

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
          setPlayerList(extractedNames);
          setRawPlayerText(extractedNames.join('\n'));
          setSaveStatus(`✓ ${extractedNames.length} spelers geïmporteerd uit ${file.name}`);
        }
      } catch (err) {
        alert('Fout bij verwerken van bestand: ' + String(err));
      }
    };
    reader.readAsBinaryString(file);
  };

  // Save Teams & Players to Session
  const handleSaveTeamsAndPlayers = async () => {
    if (!session?.id) return;
    const lines = rawPlayerText.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

    try {
      setSaveStatus('Spelers opslaan...');
      const patch = {
        gamename: gameName,
        city: city,
        nr_teams: Number(nrTeams),
        nr_players: lines.length,
        playernames: JSON.stringify(lines),
      };

      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session.id, data: patch }),
      });

      if (res.ok) {
        broadcastSessionPatch(session.id, patch);
        setPlayerList(lines);
        setSaveStatus(`✓ ${lines.length} Spelers & ${nrTeams} Teams succesvol opgeslagen!`);
        setTimeout(() => setSaveStatus(null), 3000);
      }
    } catch {
      setSaveStatus('✗ Fout bij opslaan');
    }
  };

  // Preload all media assets
  const handleStartPreload = async () => {
    setIsPreloading(true);
    let loadedCount = 0;
    const total = preloadItems.length;

    const updated = [...preloadItems];

    for (let i = 0; i < total; i++) {
      const item = updated[i];
      item.status = 'loading';
      setPreloadItems([...updated]);

      try {
        if (item.category === 'image') {
          await new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image failed to load'));
            img.src = item.url;
            if (img.decode) img.decode().catch(() => resolve());
          });
        } else {
          // Video or audio: fetch HTTP 200 into browser HTTP disk/memory cache
          const res = await fetch(item.url, { method: 'GET', cache: 'force-cache' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        }
        item.status = 'loaded';
      } catch (err: any) {
        item.status = 'error';
        item.error = err?.message || 'Load error';
      }

      loadedCount++;
      setPreloadProgress(Math.round((loadedCount / total) * 100));
      setPreloadItems([...updated]);
    }

    setIsPreloading(false);
  };

  const activeVariant = getShowVariant(activeVariantId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-800 pb-6 gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="text-3xl">{activeVariant.badgeEmoji}</span>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white">
                RankingNW — Pre-Presenter Show Control
              </h1>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              Bereid rustig de show voor, selecteer je variant, importeer spelers en preload alle media.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/presenter?view=game"
              target="_blank"
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg transition flex items-center gap-2"
            >
              <span>▶️</span> Open Presenter
            </Link>
            <Link
              href="/display"
              target="_blank"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition flex items-center gap-2"
            >
              <span>🖥️</span> Open Display
            </Link>
          </div>
        </header>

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
                Schakel direct tussen show thema’s zonder van Git branch te hoeven wisselen.
              </p>
            </div>
            <button
              onClick={handleResetShow}
              className="px-3 py-1.5 bg-red-950/80 hover:bg-red-800 text-red-300 text-xs font-semibold rounded-lg border border-red-800 transition"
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
                  onClick={() => handleSelectVariant(v.id)}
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
                      {v.id === 'halloween' && 'Inclusief Dracula, Hannibal, Creepy Trailer en 8 Halloween Finale-kaarten.'}
                      {v.id === 'standard' && 'Klassieke paars-gouden RankingNW met standaard illustraties en trailers.'}
                      {v.id === 'christmas' && 'Kerstmuziek, feestdagen dilemma’s en kerstkaarten.'}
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
              Voer show details in en sleep een Excel bestand (`.xlsx`) of plak een lijst met namen.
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
                placeholder="bv. Halloween Ranking Show"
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

          {/* Drag and Drop Zone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
            className="border-2 border-dashed border-slate-700 hover:border-indigo-500 rounded-xl p-6 text-center bg-slate-950/60 transition cursor-pointer relative"
          >
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileInput}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <div className="space-y-2">
              <span className="text-3xl">📊</span>
              <p className="text-sm font-semibold text-slate-200">
                Sleep een Excel-bestand (`.xlsx`) hierheen of klik om te uploaden
              </p>
              <p className="text-xs text-slate-500">
                Ondersteunt automatische naamextractie uit willekeurige kolommen
              </p>
            </div>
          </div>

          {/* Raw Text Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Of plak hier spelersnamen (1 per regel):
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
              onClick={handleSaveTeamsAndPlayers}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg transition"
            >
              💾 Sla Teams & Spelers Op
            </button>
          </div>
        </section>

        {/* Blok 3: MacBook Media Vault Preloader */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <span>🚀</span> 3. MacBook Media Vault Check (0–100%)
              </h2>
              <p className="text-xs text-slate-400">
                Trek alle video’s, audio en beelden vooraf in Safari’s lokale geheugen zodat de show zonder zaal-Wi-Fi draait.
              </p>
            </div>

            <button
              onClick={handleStartPreload}
              disabled={isPreloading}
              className={`px-6 py-3 rounded-xl font-bold text-white shadow-xl transition flex items-center gap-2 ${
                isPreloading
                  ? 'bg-slate-700 cursor-not-allowed'
                  : preloadProgress === 100
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-amber-600 hover:bg-amber-500'
              }`}
            >
              <span>{preloadProgress === 100 ? '✅' : '🚀'}</span>
              <span>{isPreloading ? `Laden... (${preloadProgress}%)` : preloadProgress === 100 ? 'Media 100% Gecachet' : 'Preload Alle Media Nu'}</span>
            </button>
          </div>

          {/* Progress bar */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-semibold text-slate-400">
              <span>Voortgang Preloader</span>
              <span>{preloadProgress}% ({preloadItems.filter((i) => i.status === 'loaded').length}/{preloadItems.length} bestanden)</span>
            </div>
            <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-300 ${
                  preloadProgress === 100 ? 'bg-emerald-500' : 'bg-gradient-to-r from-amber-500 to-indigo-500'
                }`}
                style={{ width: `${preloadProgress}%` }}
              />
            </div>
          </div>

          {/* Grid of Preloaded Items */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-2">
            {preloadItems.map((item) => (
              <div
                key={item.id}
                className="p-2.5 bg-slate-950 rounded-lg border border-slate-800/80 flex items-center justify-between text-xs"
              >
                <div className="truncate mr-2">
                  <span className="text-[10px] uppercase font-bold text-slate-500 mr-1.5">[{item.category}]</span>
                  <span className="text-slate-300 truncate">{item.name}</span>
                </div>
                <span>
                  {item.status === 'pending' && <span className="text-slate-600">⏳</span>}
                  {item.status === 'loading' && <span className="text-amber-400 animate-pulse">🔄</span>}
                  {item.status === 'loaded' && <span className="text-emerald-400 font-bold">✓</span>}
                  {item.status === 'error' && <span className="text-red-400 font-bold" title={item.error}>✗</span>}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
