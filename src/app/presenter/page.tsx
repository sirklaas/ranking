'use client';
import { showIdFromHeadings, headingsForShow, getMotionTitle, getRoundTitle, listShowPacks } from '../../../rankingengine/packs.ts';
import RoundTitleSequence from '@/components/common/RoundTitleSequence';
import MotionTitlePlayer from '@/components/motion/MotionTitlePlayer';
import { useSyncActiveShow } from '../../../rankingengine/activeShow.ts';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Image from 'next/image';
import RankingSessionForm from '@/components/game/RankingSessionForm';
import { RankingSession } from '@/types';
import { teamService, faseService, rankingService, motherfileService, MotherfileFases } from '@/lib/pocketbase';
import { safeJsonStr, safeJsonParse } from '@/lib/jsonUtils';
import '@/modules/fases/auto-register';
import { FASES, findFaseModule } from '@/modules/fases';
import * as top3Logic from '@/modules/top3/logic';
import { Top3State } from '@/modules/top3/types';
import * as top10Logic from '@/modules/top10/logic';
import { Top10State } from '@/modules/top10/types';
import { broadcastSessionPatch, subscribeToMediaAlerts } from '@/lib/localDisplaySync';
import {
  DurableCueQueue,
  nextSessionCueVersion,
  extractCueVersion,
  syncStoredCueVersion,
} from '@/lib/cueSync.mjs';
import { resolveDisplayMedia, useDisplayMediaOrigin, ensureLocalMediaHelper } from '@/lib/displayMedia';
import { isJefRehearsal } from '@/show/rehearsal.mjs';
import { getShowVariant, SHOW_VARIANTS, type ShowVariantId } from '@/show/variants';
import { useHealth } from '@/components/presenter/useHealth';
import { isDiyJoinMode } from '@/lib/diyJoinCore.mjs';
import HealthChip from '@/components/presenter/HealthChip';
import DashboardOverlay from '@/components/presenter/DashboardOverlay';

const APP_VERSION = "v9.4.56";

export default function PresenterPage() {
  const [currentView, setCurrentView] = useState<'list' | 'create' | 'manage' | 'game'>('list');
  const [selectedSession, setSelectedSession] = useState<RankingSession | null>(null);
  useSyncActiveShow(selectedSession?.headings);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [editingHeadings, setEditingHeadings] = useState<Record<string, { heading: string; image?: string }>>({});
  const [currentFase, setCurrentFase] = useState('01/01');
  const [introOpen, setIntroOpen] = useState(true);
  const [, setGameStarted] = useState(false);
  const [gameStartTime, setGameStartTime] = useState<Date | null>(null);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  const [gameTime, setGameTime] = useState('00:00');
  const [isClient, setIsClient] = useState(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [moduleStates, setModuleStates] = useState<Record<string, string>>({});
  const [pbStatus, setPbStatus] = useState<string>('init');
  const [isResetting, setIsResetting] = useState(false);
  const [resetStatus, setResetStatus] = useState<string | null>(null);
  const localWriteTs = useRef<number>(0); // timestamp of last local module state write
  const cueQueueRef = useRef<DurableCueQueue | null>(null);
  const [cueSyncState, setCueSyncState] = useState<{
    pendingCount: number;
    syncing: boolean;
    lastError: string | null;
    lastAckedVersion: number;
    staleServer: boolean;
  }>({ pendingCount: 0, syncing: false, lastError: null, lastAckedVersion: 0, staleServer: false });
  const mediaOrigin = useDisplayMediaOrigin();
  const [windowFocused, setWindowFocused] = useState(true);
  const [mediaErrorWarning, setMediaErrorWarning] = useState<string | null>(null);
  // Fase whose logo trailer has finished, so its round title (with music) is showing
  const [roundTitleFase, setRoundTitleFase] = useState<string | null>(null);
  // Where the logo trailer stopped, so the title music continues from exactly there
  const roundTitleStartAt = useRef(0);
  // Re-entering a round replays its trailer before the title
  useEffect(() => { setRoundTitleFase(null); }, [currentFase]);
  const [showDashboard, setShowDashboard] = useState(false);
  const health = useHealth(selectedSession?.id, currentView === 'game');
  const [liveZittenTally, setLiveZittenTally] = useState<{ red: number; blue: number; total: number }>({ red: 0, blue: 0, total: 0 });
  const [liveKrakendeCount, setLiveKrakendeCount] = useState<number>(0);

  // Keyboard shortcut 'D' toggles the Presenter Dashboard Overlay (matching /pub)
  useEffect(() => {
    if (currentView !== 'game') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = (target?.tagName || '').toLowerCase();
      if (target && (target.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select')) return;
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setShowDashboard((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentView]);

  const photoAppDisabled = useMemo(() => {
    const h = safeJsonParse<Record<string, unknown>>(selectedSession?.headings);
    return Boolean(h?._disablePhotoApp);
  }, [selectedSession?.headings]);

  const handleTogglePhotoApp = async () => {
    if (!selectedSession?.id) return;
    const h = safeJsonParse<Record<string, unknown>>(selectedSession.headings) || {};
    const nextDisabled = !h._disablePhotoApp;
    const nextHeadings = JSON.stringify({ ...h, _disablePhotoApp: nextDisabled });
    const cueVersion = nextSessionCueVersion(selectedSession.id, extractCueVersion(selectedSession));
    setSelectedSession((prev) => (prev ? { ...prev, headings: nextHeadings } : prev));
    broadcastSessionPatch(selectedSession.id, { headings: nextHeadings }, cueVersion);
    cueQueueRef.current?.enqueue({ cueVersion, data: { headings: nextHeadings } });
  };

  // Listen for Display playback / media load alerts on the same MacBook
  useEffect(() => {
    return subscribeToMediaAlerts((alert) => {
      if (selectedSession?.id && alert.sessionId && alert.sessionId !== selectedSession.id) return;
      if (alert.kind === 'recovered') {
        setMediaErrorWarning(null);
      } else {
        setMediaErrorWarning(alert.message);
      }
    });
  }, [selectedSession?.id]);

  // Clear local media warning when switching fases
  useEffect(() => {
    setMediaErrorWarning(null);
  }, [currentFase]);

  // Monitor window focus so presenter sees immediately if clicker input is lost
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFocus = () => setWindowFocused(true);
    const handleBlur = () => setWindowFocused(false);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  // Show name and player management state
  const [sessionShowName, setSessionShowName] = useState('');
  const [showNameSaveStatus, setShowNameSaveStatus] = useState<string | null>(null);
  const [isSavingVariant, setIsSavingVariant] = useState(false);
  const [variantSaveStatus, setVariantSaveStatus] = useState<string | null>(null);
  const variantSaveInFlight = useRef(false);
  const [playerItems, setPlayerItems] = useState<Array<{ id: string; team: number; name: string }>>([]);
  const [activeTeamFilter, setActiveTeamFilter] = useState<number | 'all'>('all');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTeam, setNewPlayerTeam] = useState<number>(1);
  const [isSavingPlayers, setIsSavingPlayers] = useState(false);
  const [playerSaveStatus, setPlayerSaveStatus] = useState<string | null>(null);

  // Auto-load the active session on startup (skipping the legacy Ranking Sessions list)
  const [initialLoading, setInitialLoading] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (selectedSession) {
      setInitialLoading(false);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const requestedFase = params.get('fase');
    const autoGame = params.get('view') === 'game' || Boolean(requestedFase);
    const targetSession = params.get('session') || 'latest';

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/session-state?id=${encodeURIComponent(targetSession)}`, { cache: 'no-store' });
        if (!cancelled && res.ok) {
          const data = await res.json();
          if (data?.session) {
            setSelectedSession(data.session);
            setCurrentFase(requestedFase || data.session.current_fase || '01/01');
            setCurrentView(autoGame ? 'game' : 'manage');
            return;
          }
        }
        if (!cancelled) {
          setCurrentView('create');
        }
      } catch {
        if (!cancelled) {
          setCurrentView('create');
        }
      } finally {
        if (!cancelled) {
          setInitialLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [selectedSession]);

  const handleResetGameData = async () => {
    if (!selectedSession) return;
    setIsResetting(true);
    setResetStatus('Resetting...');
    try {
      // 1. Reset main session data
      const res = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedSession.id,
          action: 'reset_joined_players'
        }),
      });

      // 2. Clear zitten_votes specifically
      fetch(`/api/zitten-vote?sessionId=${selectedSession.id}`, { method: 'DELETE' }).catch(() => {});

      // 3. Clear session-scoped endgame state
      fetch('/api/endgame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset', sessionId: selectedSession.id }),
      }).catch(() => {});

      if (res.ok) {
        setSelectedSession((prev) => prev ? {
          ...prev,
          joined_players: [],
          teamleaders: {},
          top3_state: {},
          top10_state: {},
          krakende_state: {},
          endgame_state: { selectedCard: null, playbackState: 'trailer', usedCards: [], teamSelections: {} }
        } : null);
        setResetStatus('✓ Data gereset! (0 spelers / stippen / stemmen)');
        setTimeout(() => setResetStatus(null), 3000);
      } else {
        setResetStatus('Fout bij reset');
      }
    } catch (e) {
      console.error('Failed to reset game data:', e);
      setResetStatus('Fout bij reset');
    } finally {
      setIsResetting(false);
    }
  };

  // Durable per-session cue queue: survives reload, flushes strictly in order, and coalesces intermediate transitions during outages
  useEffect(() => {
    if (!selectedSession?.id) {
      cueQueueRef.current?.dispose();
      cueQueueRef.current = null;
      return;
    }

    const sessionId = selectedSession.id;
    syncStoredCueVersion(sessionId, extractCueVersion(selectedSession));

    const queue = new DurableCueQueue({
      sessionId,
      send: async (cue: { cueVersion?: number; cueTs?: number; data?: Record<string, unknown> }) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
          const res = await fetch('/api/session-state', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              id: sessionId,
              cueVersion: cue.cueVersion,
              cueTs: cue.cueTs,
              data: cue.data,
            }),
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const json = await res.json().catch(() => ({}));
          if (typeof json?.cueVersion === 'number') {
            syncStoredCueVersion(sessionId, json.cueVersion);
          }
          setPbStatus(`✓ ${cue.data?.current_fase || 'sync'} (v${cue.cueVersion || '?'})`);
        } finally {
          clearTimeout(timer);
        }
      },
      onStatusChange: (st: {
        pendingCount: number;
        syncing: boolean;
        lastError: string | null;
        lastAckedVersion: number;
      }) => {
        setCueSyncState((prev) => ({
          ...prev,
          pendingCount: st.pendingCount,
          syncing: st.syncing,
          lastError: st.lastError,
          lastAckedVersion: st.lastAckedVersion,
        }));
        if (st.lastError) {
          setPbStatus(`⏳ Wachtrij (${st.pendingCount}) · ${st.lastError}`);
        }
      },
    });

    cueQueueRef.current = queue;
    // Flush any unsent cues hydrated from localStorage after reload or reconnect
    void queue.flush();

    const onOnline = () => void queue.flush();
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      queue.dispose();
      if (cueQueueRef.current === queue) cueQueueRef.current = null;
    };
  }, [selectedSession?.id]);

  // Reliable local-first + durable-queued phase transition
  const writeFaseToPB = useCallback(
    async (sessionId: string, fase: string) => {
      const updateData: Record<string, unknown> = { current_fase: fase };
      if (fase === '01/01') {
        updateData.joined_players = [];
        updateData.teamleaders = {};
      }
      if (fase.startsWith('17/')) {
        const qIdx = parseInt(fase.split('/')[1] || '0', 10);
        updateData.top10_state = JSON.stringify({
          currentFase: fase,
          currentQuestion: {
            questionIndex: qIdx,
            phase: 'voting',
            votes: [],
            results: [],
          },
        });
      }
      if (fase.startsWith('10/')) {
        const qIdx = parseInt(fase.split('/')[1] || '0', 10);
        updateData.top3_state = JSON.stringify({
          currentFase: fase,
          currentQuestion: {
            questionIndex: qIdx,
            phase: 'voting',
            votes: [],
            results: [],
          },
        });
      }
      if (fase === '20/01') {
        const cur = (selectedSession as Record<string, unknown> | null)?.endgame_state as
          | { usedCards?: string[] }
          | undefined;
        if (!cur?.usedCards?.length) {
          updateData.endgame_state = {
            selectedCard: null,
            playbackState: 'trailer',
            usedCards: [],
            teamSelections: {},
          };
        }
      }

      const knownServerVer = extractCueVersion(selectedSession);
      const cueVersion = nextSessionCueVersion(sessionId, knownServerVer);
      localWriteTs.current = Date.now();

      // 1. Broadcast immediately to Display in 0 ms over local channel with monotonic cueVersion
      broadcastSessionPatch(sessionId, updateData, cueVersion);

      // 2. Enqueue durably in localStorage-backed queue for ordered server delivery
      if (cueQueueRef.current && cueQueueRef.current.sessionId === sessionId) {
        cueQueueRef.current.enqueue({ cueVersion, data: updateData });
      } else {
        await fetch('/api/session-state', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: sessionId, cueVersion, data: updateData }),
        }).catch(() => {});
      }
    },
    [selectedSession]
  );

  // Ensure active session claims priority=1 so Display polls and connects to this session
  useEffect(() => {
    if (selectedSession && currentView === 'game') {
      if (isJefRehearsal(selectedSession)) return;
      const sess = selectedSession as unknown as Record<string, unknown>;
      if (sess.priority !== 1) {
        rankingService.updateSession(selectedSession.id, { priority: 1 }).catch(() => {});
        fetch('/api/session-state', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: selectedSession.id, data: { priority: 1 } })
        }).catch(() => {});
      }
    }
  }, [currentView, selectedSession?.id]);


  // Subscribe to PB real-time updates for the active session (to show live votes arriving)
  useEffect(() => {
    if (!selectedSession) return;
    type PBEvent = { record?: Partial<RankingSession> } | Partial<RankingSession>;
    const unsub = rankingService.subscribeToRankings(async (e: unknown) => {
      try {
        const evt = e as PBEvent;
        const rec = (evt && ('record' in evt ? evt.record : evt)) as Partial<RankingSession> | undefined;
        if (!rec || rec.id !== selectedSession.id) return;
        // Ignore stale PB realtime echoes while local cue queue has unsent newer cues
        if ((cueQueueRef.current?.items?.length || 0) > 0) return;

        // Merge incoming PB state directly into selectedSession
        setSelectedSession((prev) => prev ? { ...prev, ...rec } : null);
      } catch (err) { }
    });
    return () => { unsub.then(u => u()).catch(() => { }); };
  }, [selectedSession?.id]);

  // Lightweight single-flight fallback telemetry poll (2s) so Presenter never misses received/expected votes if PB SSE drops
  useEffect(() => {
    if (currentView !== 'game' || !selectedSession?.id) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;
    const sessionId = selectedSession.id;

    const scheduleNext = () => {
      if (!active) return;
      timer = setTimeout(() => {
        void runCycle();
      }, 2000);
    };

    const runCycle = async () => {
      if (!active) return;
      const controller = new AbortController();
      activeController = controller;
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      try {
        const tasks: Promise<void>[] = [];

        // Never overwrite Presenter's local phase/module state while durable cues are still waiting to sync!
        const queueBusy = (cueQueueRef.current?.items?.length || 0) > 0 || cueQueueRef.current?.inFlight;
        if (!queueBusy && Date.now() - localWriteTs.current >= 2500) {
          tasks.push(
            fetch(`/api/session-state?id=${encodeURIComponent(sessionId)}`, {
              signal: controller.signal,
              cache: 'no-store',
            }).then(async (sRes) => {
              if (!active || !sRes.ok) return;
              const sData = await sRes.json();
              if (!active) return;
              setCueSyncState((prev) => ({ ...prev, staleServer: Boolean(sData?.stale) }));
              if (sData?.session && sData.session.id === sessionId && !sData?.stale) {
                syncStoredCueVersion(sessionId, extractCueVersion(sData.session));
                setSelectedSession((prev) => (prev ? { ...prev, ...sData.session } : prev));
              }
            })
          );
        }

        if (currentFase.startsWith('07/') && currentFase !== '07/01') {
          tasks.push(
            fetch(`/api/zitten-vote?sessionId=${encodeURIComponent(sessionId)}&fase=${encodeURIComponent(currentFase)}`, {
              signal: controller.signal,
              cache: 'no-store',
            }).then(async (zRes) => {
              if (!active || !zRes.ok) return;
              const zData = await zRes.json();
              if (!active) return;
              setLiveZittenTally({
                red: Number(zData.red) || 0,
                blue: Number(zData.blue) || 0,
                total: Number(zData.total) || 0,
              });
            })
          );
        } else if (currentFase === '13/02' || currentFase === '13/03') {
          const polarity = currentFase === '13/02' ? 'positive' : 'negative';
          tasks.push(
            fetch(`/api/krakende-vote?sessionId=${encodeURIComponent(sessionId)}&fase=${polarity}`, {
              signal: controller.signal,
              cache: 'no-store',
            }).then(async (kRes) => {
              if (!active || !kRes.ok) return;
              const kData = await kRes.json();
              if (!active) return;
              setLiveKrakendeCount(Array.isArray(kData?.votes) ? kData.votes.length : 0);
            })
          );
        }

        if (tasks.length > 0) {
          await Promise.allSettled(tasks);
        }
      } catch {
        // ignore transient network/abort error
      } finally {
        clearTimeout(timeoutId);
        if (activeController === controller) {
          activeController = null;
        }
        scheduleNext();
      }
    };

    void runCycle();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      activeController?.abort();
    };
  }, [currentView, selectedSession?.id, currentFase]);

  const voteTelemetry = useMemo(() => {
    if (!selectedSession) return null;
    const rosterCount = teamService.parsePlayerNames(selectedSession.playernames || '').length || selectedSession.nr_players || 0;
    const rawJoined = (selectedSession as unknown as Record<string, unknown>).joined_players;
    const joinedCount = Array.isArray(rawJoined)
      ? rawJoined.length
      : rawJoined && typeof rawJoined === 'object'
      ? Object.keys(rawJoined).length
      : 0;
    const expected = joinedCount > 0 ? joinedCount : rosterCount;

    if (currentFase === '01/02' || currentFase === '01/03') {
      return { label: 'Aangemeld', received: joinedCount, expected: rosterCount, detail: null };
    }
    if (currentFase === '01/07') {
      const rawLeaders = (selectedSession as unknown as Record<string, unknown>).teamleaders;
      const parsed =
        typeof rawLeaders === 'string'
          ? safeJsonParse<Record<string, Record<string, number>>>(rawLeaders)
          : (rawLeaders as Record<string, Record<string, number>> | undefined);
      const received = parsed
        ? Object.entries(parsed)
            .filter(([k]) => k.startsWith('team_'))
            .flatMap(([, counts]) => Object.values(counts || {}))
            .reduce((sum, n) => sum + (Number(n) || 0), 0)
        : 0;
      return { label: 'Teamleider-stemmen', received, expected, detail: joinedCount > 0 && rosterCount > joinedCount ? `${rosterCount} op lijst` : null };
    }
    if (currentFase.startsWith('07/') && currentFase !== '07/01') {
      return {
        label: 'Zitten & Staan',
        received: liveZittenTally.total,
        expected,
        detail: `🔴 ${liveZittenTally.red} · 🔵 ${liveZittenTally.blue}`,
      };
    }
    if (currentFase.startsWith('10/') && currentFase !== '10/01') {
      const raw = moduleStates['top3_state'] || safeJsonStr((selectedSession as unknown as Record<string, unknown>).top3_state);
      const t3 = safeJsonParse<Top3State>(raw);
      const received = t3?.currentQuestion?.votes?.length || 0;
      return {
        label: t3?.currentQuestion?.phase === 'results' ? 'Top 3 (Resultaat)' : 'Top 3 stemmen',
        received,
        expected,
        detail: null,
      };
    }
    if (currentFase === '13/02' || currentFase === '13/03') {
      return {
        label: currentFase === '13/02' ? 'Krakende (+)' : 'Krakende (-)',
        received: liveKrakendeCount,
        expected,
        detail: null,
      };
    }
    if (currentFase.startsWith('17/') && currentFase !== '17/01' && currentFase !== '17/02') {
      const raw = moduleStates['top10_state'] || safeJsonStr((selectedSession as unknown as Record<string, unknown>).top10_state);
      const t10 = safeJsonParse<Top10State>(raw);
      const received = t10?.currentQuestion?.votes?.length || 0;
      return {
        label: t10?.currentQuestion?.phase === 'results' ? 'Top 10 (Resultaat)' : 'Top 10 stemmen',
        received,
        expected,
        detail: null,
      };
    }
    return joinedCount > 0 ? { label: 'Spelers actief', received: joinedCount, expected: rosterCount, detail: null } : null;
  }, [selectedSession, currentFase, liveZittenTally, liveKrakendeCount, moduleStates]);

  // Sync all module states from session (generic)
  useEffect(() => {
    if (selectedSession && selectedSession.current_fase && selectedSession.current_fase !== currentFase) {
      setCurrentFase(selectedSession.current_fase);
    }
  }, [selectedSession?.current_fase]);

  // Sync all module states from session (generic) — top-level PB fields only
  // SKIP if a local write happened < 3s ago (prevents PB subscription from reverting V/R state)
  useEffect(() => {
    if (!selectedSession) return;
    if (Date.now() - localWriteTs.current < 3000) {
      console.log('[Presenter] Skipping PB module state sync (local write lockout)');
      return;
    }
    const newStates: Record<string, string> = {};
    Object.values(FASES).forEach((mod) => {
      const sf = mod.stateField;
      if (!sf) return;
      const str = safeJsonStr((selectedSession as Record<string, unknown>)[sf]);
      if (str) newStates[sf] = str;
    });
    setModuleStates((prev) => ({ ...prev, ...newStates }));
  }, [selectedSession]);

  // Simplified preview for the Next panel (no upload UI, no file path)
  const renderNextPreview = (media: { type: 'video' | 'image', path: string, name: string, heading?: string, fase?: string } | null) => {
    if (!media) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center text-[#a99f86] uppercase tracking-[0.16em] text-sm">
          Einde van de show
        </div>
      );
    }
    const nextMotion = getMotionTitle(showIdFromHeadings(selectedSession?.headings), media.fase);
    if (nextMotion) {
      return (
        <div className="relative w-full h-full">
          <MotionTitlePlayer heading={media.heading || ''} look={nextMotion.look} particles={nextMotion.particles} font={nextMotion.font} stillAt={Infinity} />
          <div className="absolute bottom-1 right-2 text-white/70 text-xs font-mono">{media.fase} · motion {nextMotion.look}</div>
        </div>
      );
    }
    if (!media.path) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#e9dfc2] px-6 text-center bg-[#0a1638]">
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#ffc857]">Fase {media.fase}</div>
          <div className="text-2xl font-light whitespace-pre-line" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
            {formatHeading(media.heading || '')}
          </div>
        </div>
      );
    }
    if (media.type === 'video') {
      return (
        <div className="w-full h-full flex flex-col">
          {media.heading && (
            <div className="text-center py-2 px-4 bg-[#0f1d4a] text-[#e9dfc2] border-b border-[#ffffff14]">
              <div style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 300, fontSize: '22px', lineHeight: 1.2 }}>
                {media.heading}
              </div>
              {media.fase && (
                <div className="text-xs opacity-70">Fase {media.fase}</div>
              )}
            </div>
          )}
          <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-[#070f29]">
            <video
              src={media.path}
              className="w-full h-full object-cover"
              muted
              preload="metadata"
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget; v.currentTime = 0.1;
              }}
              onError={() => { /* silent */ }}
            />
            <div className="absolute bottom-2 left-2 rounded-full border border-[#ffffff22] bg-[#070f29]/80 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-[#a99f86]">Video</div>
          </div>
        </div>
      );
    }
    return (
      <div className="w-full h-full flex flex-col">
        {media.heading && (
          <div className="text-center py-2 px-4 bg-[#0f1d4a] text-[#e9dfc2] border-b border-[#ffffff14]">
            <div style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 300, fontSize: '22px', lineHeight: 1.2 }}>
              {media.heading}
            </div>
            {media.fase && (
              <div className="text-xs opacity-70">Fase {media.fase}</div>
            )}
          </div>
        )}
        <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-[#070f29]">
          <Image src={media.path} alt={media.name} fill className="object-cover" />
        </div>
      </div>
    );
  };

  // Initialize client-side state to prevent hydration errors
  useEffect(() => {
    setIsClient(true);
    setCurrentTime(new Date());
  }, []);

  // Update current time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
      if (gameStartTime) {
        const elapsed = Math.floor((Date.now() - gameStartTime.getTime()) / 1000);
        const minutes = Math.floor(elapsed / 60);
        const seconds = elapsed % 60;
        setGameTime(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [gameStartTime]);



  // Define fase groups
  const introSteps = [
    { fase: '01/01', label: 'QR & Teams', icon: '📱' },
    { fase: '01/02', label: 'Aanmelden', icon: '🙋' },
    { fase: '01/04', label: 'Teamnaam', icon: '🏷️' },
    { fase: '01/05', label: 'Teamyell', icon: '📣' },
    { fase: '01/06', label: 'Selfie Video', icon: '🤳' },
    { fase: '01/07', label: 'Teamleider', icon: '👑' },
  ];

  const faseGroups = {
    '1': { name: 'Intro', fases: ['01/01', '01/02', '01/04', '01/05', '01/06', '01/07'] },
    '7': { name: 'Zitten en Staan', fases: ['07/01', '07/05', '07/06', '07/07', '07/08', '07/09', '07/10', '07/11', '07/12', '07/13', '07/14', '07/15'] },
    '10': { name: 'De Top 3', fases: ['10/01', '10/05', '10/06', '10/07', '10/08', '10/09', '10/10', '10/11', '10/12', '10/13'] },
    '13': { name: 'Krakende Karakters', fases: ['13/01', '13/02', '13/03', '13/04', '13/05'] },
    '17': { name: 'Top 10', fases: ['17/01', '17/05', '17/06', '17/07', '17/08', '17/09', '17/10', '17/11', '17/12', '17/13', '17/14'] },
    '20': { name: 'De Finale', fases: ['20/01'] }
  };

  // Get current fase group
  const getCurrentFaseGroup = () => {
    for (const [groupKey, group] of Object.entries(faseGroups)) {
      if (group.fases.includes(currentFase)) {
        return groupKey;
      }
    }
    return '1';
  };

  // Get filtered fases based on current selection
  const getFilteredFases = () => {
    const currentGroup = getCurrentFaseGroup();
    return faseGroups[currentGroup as keyof typeof faseGroups]?.fases || [];
  };

  const handleSessionCreated = (session: RankingSession) => {
    setSelectedSession(session);
    setCurrentView('manage');
    setRefreshTrigger(prev => prev + 1);
  };

  const loadMasterTemplate = async () => {
    // Use built-in default headings (motherfile API was removed)
    try {
      return faseService.parseHeadings(faseService.createDefaultHeadings());
    } catch (error) {
      console.log('Could not load master template, using defaults', error);
      return null;
    }
  };



  const handleStartRankingGame = () => {
    console.log('Start Ranking Game clicked!', { selectedSession, currentView });
    if (!selectedSession) {
      console.log('No selected session - returning');
      return;
    }

    // Check MacBook local media helper (127.0.0.1:4322) and auto-start it if not running
    void ensureLocalMediaHelper().then((health) => {
      if (health.reachable) {
        if (health.autoStarted) {
          setSaveBanner('✓ MacBook Media Helper automatisch gestart (127.0.0.1:4322)');
          window.setTimeout(() => setSaveBanner((prev) => (prev?.includes('Media Helper') ? null : prev)), 5000);
        }
      } else {
        setSaveBanner('⚠️ MacBook Media Helper (127.0.0.1:4322) draait niet — start scripts/start-local-media.command');
      }
    });

    console.log('Setting game started and changing view to game');
    setGameStarted(true);
    setGameStartTime(new Date());
    setCurrentView('game');
    setCurrentFase('01/01');

    // Claim priority=1 for this session so the Display automatically follows it
    const claimPriorityAndStart = async () => {
      try {
        if (isJefRehearsal(selectedSession)) {
          await writeFaseToPB(selectedSession.id, '01/01');
          return;
        }
        const all = await rankingService.getAllSessions();
        for (const s of all) {
          if ((s as unknown as Record<string, unknown>).priority === 1 && s.id !== selectedSession.id) {
            await rankingService.updateSession(s.id, { priority: 0 });
          }
        }
        const headingsObj = typeof selectedSession.headings === 'string'
          ? JSON.parse(selectedSession.headings || '{}')
          : { ...((selectedSession.headings as Record<string, unknown>) || {}) };
        headingsObj._lastActivated = Date.now();
        await rankingService.updateSession(selectedSession.id, {
          current_fase: '01/01',
          headings: JSON.stringify(headingsObj),
          priority: 1
        });
        console.log('Successfully claimed priority=1 for new active game');
      } catch (e) {
        console.error('Failed to claim priority:', e);
        writeFaseToPB(selectedSession.id, '01/01');
      }
    };
    claimPriorityAndStart();

    console.log('State updated - should show game interface now');
  };

  const handlePhaseNavigation = (fase: string) => {
    setCurrentFase(fase);
    // Update the session's current fase in the database
    if (selectedSession) {
      writeFaseToPB(selectedSession.id, fase);
    }
  };


  const getCurrentDisplay = () => {
    if (!selectedSession) return 'No session selected';
    const headings = faseService.parseHeadings(selectedSession.headings || '{}');
    return headings[currentFase]?.heading || `Fase ${currentFase}`;
  };

  // Removed unused getNextDisplay

  const getNextMedia = () => {
    if (!selectedSession) {
      console.log('No selected session');
      return null;
    }

    const nextFaseKey = getNextFaseGlobal(currentFase);
    if (!nextFaseKey || nextFaseKey === currentFase) {
      return null;
    }

    // Use currently edited headings as source of truth (falls back to session JSON)
    const headings = Object.keys(editingHeadings).length
      ? editingHeadings
      : faseService.parseHeadings(selectedSession.headings || '{}');

    const item = headings[nextFaseKey] || { heading: `Fase ${nextFaseKey}`, image: '' };
    const fileName = item.image || '';
    const rawPath = fileName ? motherfileService.fileUrl(fileName, showIdFromHeadings(selectedSession.headings)) : '';
    const path = rawPath ? resolveDisplayMedia(rawPath, mediaOrigin) : '';
    const isVideo = /\.(mp4|mov|avi|m4v|webm)$/i.test(rawPath || fileName);

    return {
      type: isVideo ? ('video' as const) : ('image' as const),
      path,
      name: fileName,
      heading: item.heading || `Fase ${nextFaseKey}`,
      fase: nextFaseKey,
    };
  };


  const handleSessionSelect = async (session: RankingSession) => {
    setVariantSaveStatus(null);
    setSelectedSession(session);
    setCurrentView('manage');
    // Load existing headings or import master template if empty
    let headings = faseService.parseHeadings(session.headings || '{}');



    setEditingHeadings(headings);
    setCurrentFase(session.current_fase || '01/01');
    setSessionShowName(session.showname || '');

    const rawList = teamService.parsePlayerNames(session.playernames || '');
    const items = rawList.map((raw, idx) => {
      const teamNum = teamService.getPlayerTeamNumber(raw) || ((idx % (session.nr_teams || 4)) + 1);
      const cleanName = teamService.getDisplayPlayerName(raw);
      return { id: `p_${idx}_${Date.now()}_${raw}`, team: teamNum, name: cleanName };
    });
    setPlayerItems(items);
  };

  const handlePlayerNameChange = (id: string, newName: string) => {
    setPlayerItems(prev => prev.map(p => p.id === id ? { ...p, name: newName } : p));
  };

  const handlePlayerTeamChange = (id: string, newTeam: number) => {
    setPlayerItems(prev => prev.map(p => p.id === id ? { ...p, team: newTeam } : p));
  };

  const handleDeletePlayer = (id: string) => {
    setPlayerItems(prev => prev.filter(p => p.id !== id));
  };

  const handleAddPlayer = () => {
    if (!newPlayerName.trim()) return;
    const newId = `p_new_${Date.now()}`;
    setPlayerItems(prev => [...prev, { id: newId, team: newPlayerTeam, name: newPlayerName.trim() }]);
    setNewPlayerName('');
  };

  const handleSavePlayers = async () => {
    if (!selectedSession) return;
    setIsSavingPlayers(true);
    setPlayerSaveStatus('Opslaan...');
    try {
      const formatted = playerItems
        .filter(p => p.name.trim().length > 0)
        .map(p => `${p.team.toString().padStart(3, '0')} ${p.name.trim()}`)
        .join(', ');

      await rankingService.updateSession(selectedSession.id, {
        playernames: formatted,
        nr_players: playerItems.length,
      });

      setSelectedSession(prev => prev ? {
        ...prev,
        playernames: formatted,
        nr_players: playerItems.length,
      } : null);

      setPlayerSaveStatus('✓ Spelerslijst opgeslagen!');
      setTimeout(() => setPlayerSaveStatus(null), 3000);
    } catch (e) {
      console.error('Failed to save players:', e);
      setPlayerSaveStatus('Fout bij opslaan');
    } finally {
      setIsSavingPlayers(false);
    }
  };

  const handleSaveShowName = async () => {
    if (!selectedSession || !sessionShowName.trim()) return;
    try {
      await rankingService.updateSession(selectedSession.id, {
        showname: sessionShowName.trim(),
      });
      setSelectedSession(prev => prev ? {
        ...prev,
        showname: sessionShowName.trim(),
      } : null);
      setShowNameSaveStatus('✓ Naam opgeslagen!');
      setTimeout(() => setShowNameSaveStatus(null), 3000);
    } catch (e) {
      console.error('Failed to save show name:', e);
      setShowNameSaveStatus('Fout bij opslaan');
    }
  };

  const handleSelectShowVariant = async (variantId: ShowVariantId) => {
    if (!selectedSession || variantSaveInFlight.current) return;
    const sessionId = selectedSession.id;
    variantSaveInFlight.current = true;
    setIsSavingVariant(true);
    setVariantSaveStatus('Show opslaan…');
    try {
      const headings = safeJsonParse<Record<string, unknown>>(selectedSession.headings);
      // Never discard existing content if the stored headings cannot be read.
      if (selectedSession.headings && (!headings || Array.isArray(headings) || typeof headings !== 'object')) {
        throw new Error('Invalid session headings');
      }
      const patch = { headings: JSON.stringify(headingsForShow(headings, variantId)) };
      const response = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: sessionId, data: patch }),
      });
      if (!response.ok) throw new Error('Failed to save show variant');
      setSelectedSession(prev => prev?.id === sessionId ? { ...prev, ...patch } : prev);
      // The editor now shows the chosen show's questions and media
      setEditingHeadings(faseService.parseHeadings(patch.headings));
      broadcastSessionPatch(sessionId, patch);
      setVariantSaveStatus(`✓ ${SHOW_VARIANTS[variantId].name} opgeslagen`);
    } catch {
      setVariantSaveStatus('Opslaan mislukt. Je vorige show blijft geselecteerd. Probeer opnieuw.');
    } finally {
      variantSaveInFlight.current = false;
      setIsSavingVariant(false);
    }
  };

  const handleHeadingUpdate = (fase: string, heading: string, image?: string) => {
    setEditingHeadings(prev => ({
      ...prev,
      [fase]: { heading, image }
    }));
  };

  const updateMasterTemplate = async (_headings: Record<string, { heading: string; image?: string }>) => {
    // No-op: media is now served from pinkmilk.eu, headings are saved per-session
    return { success: true, message: 'Headings saved to session (pinkmilk.eu for media)' };
  };

  const saveHeadings = async (options?: { updateMotherfile?: boolean }) => {
    if (!selectedSession) return;

    try {
      // Keep session metadata (including the chosen show) when saving slide edits.
      const headingsJson = JSON.stringify({
        ...safeJsonParse<Record<string, unknown>>(selectedSession.headings),
        ...editingHeadings,
      });

      // Save to current session
      await rankingService.updateSession(selectedSession.id, {
        headings: headingsJson,
        current_fase: currentFase
      });

      // Update local session
      setSelectedSession(prev => prev ? {
        ...prev,
        headings: headingsJson,
        current_fase: currentFase
      } : null);

      // Optionally update the motherfile (global defaults)
      if (options?.updateMotherfile) {
        const masterResult = await updateMasterTemplate(editingHeadings);
        if (!masterResult.success) {
          console.warn('Motherfile update warning:', masterResult.message);
        }
      }

      // Show subtle inline banner instead of alerts
      setSaveBanner(options?.updateMotherfile
        ? 'Saved. Global defaults updated.'
        : 'Saved. This show only.');
      setTimeout(() => setSaveBanner(null), 3500);
    } catch (error) {
      console.error('Error saving headings:', error);
      setSaveBanner('Failed to save. See console for details.');
      setTimeout(() => setSaveBanner(null), 5000);
    }
  };

  // Removed unused loadNewStructure

  const handleBackToList = () => {
    setCurrentView('list');
    setSelectedSession(null);
  };

  // State for real display data
  // (Removed unused displayData and loadDisplayData to satisfy lint)
  // const [displayData, setDisplayData] = useState<{playersByTeam: Record<number, string[]>, gameCode: string} | null>(null);
  // const loadDisplayData = useCallback(async () => {
  //   if (!selectedSession) return;
  //   try {
  //     // Get the same team assignments as the Display page
  //     const playerNames = teamService.parsePlayerNames(selectedSession.playernames || '');
  //     const teamAssignments = teamService.generateTeamAssignments(playerNames, selectedSession.nr_teams || 1);
  //     const gameCode = Math.floor(1000 + Math.random() * 9000).toString();
  //     
  //     setDisplayData({
  //       playersByTeam: teamAssignments,
  //       gameCode: gameCode
  //     });
  //   } catch (error) {
  //     console.error('Error loading display data:', error);
  //   }
  // }, [selectedSession]);



  const getHeadingsSource = useCallback(() => {
    if (!selectedSession) return {} as Record<string, { heading: string; image?: string }>;
    const parsed = faseService.parseHeadings(selectedSession.headings || '{}');
    return Object.keys(editingHeadings).length ? editingHeadings : parsed;
  }, [selectedSession, editingHeadings]);

  // Ordered fase keys globally across explicitly configured groups
  const getOrderedFasesGlobal = useCallback(() => {
    const fg = {
      '1': ['01/01', '01/02', '01/04', '01/05', '01/06', '01/07'],
      '7': ['07/01', '07/05', '07/06', '07/07', '07/08', '07/09', '07/10', '07/11', '07/12', '07/13', '07/14', '07/15'],
      '10': ['10/01', '10/05', '10/06', '10/07', '10/08', '10/09', '10/10', '10/11', '10/12', '10/13'],
      '13': ['13/01', '13/02', '13/03', '13/04', '13/05'],
      '17': ['17/01', '17/05', '17/06', '17/07', '17/08', '17/09', '17/10', '17/11', '17/12', '17/13', '17/14'],
      '20': ['20/01']
    };
    const keys: string[] = [];
    const orderedGroups = ['1', '7', '10', '13', '17', '20'];
    orderedGroups.forEach(g => {
      keys.push(...(fg[g as keyof typeof fg] || []));
    });
    return keys;
  }, []);

  // Build media descriptor for a specific fase key from headings/motherfile
  const getMediaForFase = useCallback((faseKey: string) => {
    const headings = getHeadingsSource();
    const item = headings[faseKey];
    if (!item?.image || item.image.trim() === '') return null;
    let fileName = item.image;

    const rawPath = motherfileService.fileUrl(fileName, showIdFromHeadings(selectedSession?.headings));
    const path = resolveDisplayMedia(rawPath, mediaOrigin);
    const isVideo = /\.(mp4|mov|avi|m4v|webm)$/i.test(rawPath || fileName);
    return {
      type: isVideo ? 'video' as const : 'image' as const,
      path,
      name: fileName,
      heading: item.heading || `Fase ${faseKey}`,
      fase: faseKey,
    };
  }, [getHeadingsSource, selectedSession?.headings, mediaOrigin]);

  const getNextFaseGlobal = useCallback((faseKey: string) => {
    const ordered = getOrderedFasesGlobal();
    const idx = ordered.indexOf(faseKey);
    if (idx === -1 || idx === ordered.length - 1) return faseKey;
    return ordered[idx + 1];
  }, [getOrderedFasesGlobal]);

  const getPrevFaseGlobal = useCallback((faseKey: string) => {
    const ordered = getOrderedFasesGlobal();
    const idx = ordered.indexOf(faseKey);
    if (idx === -1 || idx === 0) return faseKey;
    return ordered[idx - 1];
  }, [getOrderedFasesGlobal]);

  const currentVideoRef = useRef<HTMLVideoElement | null>(null);
  const [presenterAudio, setPresenterAudio] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('presenter_audio_enabled');
      if (saved !== null) return saved === 'true';
    }
    return true; // Default ON: MacBook is connected to amplifier/speakers!
  });

  // Global gesture unlock on presenter to ensure audio permission is active without restarting paused video
  useEffect(() => {
    const handleGesture = () => {
      const v = currentVideoRef.current;
      if (v && presenterAudio) {
        v.muted = false;
        v.volume = 1;
        if (v.paused) v.play().catch(() => {});
      }
    };
    window.addEventListener('click', handleGesture, { capture: true });
    window.addEventListener('keydown', handleGesture, { capture: true });
    return () => {
      window.removeEventListener('click', handleGesture, { capture: true });
      window.removeEventListener('keydown', handleGesture, { capture: true });
    };
  }, [presenterAudio]);

  // Play video with sound whenever currentFase changes; fallback to muted if browser blocks unmuted autoplay
  const playedFaseRef = useRef<string>('');
  useEffect(() => {
    const v = currentVideoRef.current;
    if (!v) return;
    if (currentFase !== playedFaseRef.current) {
      playedFaseRef.current = currentFase;
      v.currentTime = 0;
      if (presenterAudio) {
        v.muted = false;
        v.volume = 1;
        const p = v.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err) => {
            console.warn('[Presenter] Unmuted autoplay blocked by browser policy, falling back to muted:', err);
            v.defaultMuted = true;
            v.muted = true;
            v.setAttribute('muted', '');
            v.play().catch(() => {});
          });
        }
      } else {
        v.defaultMuted = true;
        v.muted = true;
        v.setAttribute('muted', '');
        v.volume = 1;
        v.play().catch(() => {});
      }
    } else {
      v.muted = !presenterAudio;
      v.volume = 1;
    }
  }, [currentFase, presenterAudio]);

  const formatHeading = (text?: string) => {
    if (!text) return '';
    // Replace '/n' or '/N' tokens with new lines
    return text.replace(/\/n/gi, '\n');
  };
  // Generic Arrow / Number key navigation globally
  useEffect(() => {
    if (currentView !== 'game') return;
    const onKey = async (e: KeyboardEvent) => {
      // Ignore when typing in inputs/textareas/selects or contentEditable
      const target = e.target as HTMLElement | null;
      const tag = (target?.tagName || '').toLowerCase();
      const isEditable = !!(target && (target.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select'));
      if (isEditable) return;

      const isNext = e.key === 'ArrowRight' || e.key === ']' || e.key === 'PageDown' || e.key === '1';
      const isPrev = e.key === 'ArrowLeft' || e.key === '[' || e.key === 'PageUp' || e.key === '2';
      if (!isNext && !isPrev) return;

      // In finale (20/01), handled internally inside PresenterView
      if (currentFase === '20/01') return;

      e.preventDefault();

      if (isNext) {
        // TOP 3: If on question (10/05..10/13) and in 'voting' phase, run Toon Resultaten!
        if (currentFase.startsWith('10/') && currentFase !== '10/01') {
          const raw = moduleStates['top3_state'] || (selectedSession?.top3_state as string | undefined);
          const t3 = safeJsonParse<Top3State>(raw);
          const curPhase = t3?.currentQuestion?.phase || 'voting';

          if (curPhase === 'voting') {
            if (selectedSession) {
              const localVotes = t3?.currentQuestion?.votes || [];
              const immediateResults = top3Logic.computeResults(localVotes);
              const immediateState: Top3State = {
                ...(t3 || top3Logic.getInitialState()),
                currentQuestion: {
                  ...(t3?.currentQuestion || top3Logic.getInitialState().currentQuestion),
                  phase: 'results',
                  results: immediateResults,
                },
              };
              localWriteTs.current = Date.now();
              setModuleStates((prev) => ({ ...prev, top3_state: JSON.stringify(immediateState) }));
              broadcastSessionPatch(selectedSession.id, { top3_state: JSON.stringify(immediateState) });

              top3Logic.showResults(selectedSession.id, immediateState).then((freshState) => {
                setModuleStates((prev) => ({ ...prev, top3_state: JSON.stringify(freshState) }));
              }).catch(console.error);
            }
            return;
          }
        }

        // TOP 10: If on question (17/05..17/14) and in 'voting' phase, run Toon Resultaten!
        if (currentFase.startsWith('17/') && currentFase !== '17/01' && currentFase !== '17/02') {
          const raw = moduleStates['top10_state'] || (selectedSession?.top10_state as string | undefined);
          const t10 = safeJsonParse<Top10State>(raw);
          const curPhase = t10?.currentQuestion?.phase || 'voting';

          if (curPhase === 'voting') {
            if (selectedSession) {
              const localVotes = t10?.currentQuestion?.votes || [];
              const immediateResults = top10Logic.computeResults(localVotes);
              const immediateState: Top10State = {
                ...(t10 || top10Logic.getInitialState()),
                currentQuestion: {
                  ...(t10?.currentQuestion || top10Logic.getInitialState().currentQuestion),
                  phase: 'results',
                  results: immediateResults,
                },
              };
              localWriteTs.current = Date.now();
              setModuleStates((prev) => ({ ...prev, top10_state: JSON.stringify(immediateState) }));
              broadcastSessionPatch(selectedSession.id, { top10_state: JSON.stringify(immediateState) });

              top10Logic.showResults(selectedSession.id, immediateState).then((freshState) => {
                setModuleStates((prev) => ({ ...prev, top10_state: JSON.stringify(freshState) }));
              }).catch(console.error);
            }
            return;
          }
        }

        let next = getNextFaseGlobal(currentFase);
        setCurrentFase(next);
        if (selectedSession) {
          writeFaseToPB(selectedSession.id, next);
        }
      } else if (isPrev) {
        // TOP 3: If in 'results' phase, revert to 'voting'!
        if (currentFase.startsWith('10/') && currentFase !== '10/01') {
          const raw = moduleStates['top3_state'] || (selectedSession?.top3_state as string | undefined);
          const t3 = safeJsonParse<Top3State>(raw);
          if (t3?.currentQuestion?.phase === 'results') {
            if (selectedSession) {
              const newState = {
                ...(t3 || {}),
                currentQuestion: {
                  ...(t3?.currentQuestion || {}),
                  phase: 'voting' as const,
                }
              };
              await top3Logic.persistState(selectedSession.id, newState as Top3State);
              localWriteTs.current = Date.now();
              setModuleStates((prev) => ({ ...prev, top3_state: JSON.stringify(newState) }));
            }
            return;
          }
        }

        // TOP 10: If in 'results' phase, revert to 'voting'!
        if (currentFase.startsWith('17/') && currentFase !== '17/01' && currentFase !== '17/02') {
          const raw = moduleStates['top10_state'] || (selectedSession?.top10_state as string | undefined);
          const t10 = safeJsonParse<Top10State>(raw);
          if (t10?.currentQuestion?.phase === 'results') {
            if (selectedSession) {
              const newState = {
                ...(t10 || {}),
                currentQuestion: {
                  ...(t10?.currentQuestion || {}),
                  phase: 'voting' as const,
                }
              };
              await top10Logic.persistState(selectedSession.id, newState as Top10State);
              localWriteTs.current = Date.now();
              setModuleStates((prev) => ({ ...prev, top10_state: JSON.stringify(newState) }));
            }
            return;
          }
        }

        const prev = getPrevFaseGlobal(currentFase);
        setCurrentFase(prev);
        if (selectedSession) {
          writeFaseToPB(selectedSession.id, prev);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentView, currentFase, selectedSession, moduleStates, getNextFaseGlobal, getPrevFaseGlobal, writeFaseToPB]);

  // No presenter-side autoplay; Display page handles playback

  // No Space shortcut in presentation mode

  const renderGameInterface = () => {
    if (!selectedSession) return null;

    const phaseButtons = [
      { label: '1', name: 'Intro', fases: faseGroups['1'].fases },
      { label: '2', name: 'Zitten en Staan', fases: faseGroups['7'].fases },
      { label: '3', name: 'De Top 3', fases: faseGroups['10'].fases },
      { label: '4', name: 'Krakende Karakters', fases: faseGroups['13'].fases },
      { label: '5', name: 'Top 10', fases: faseGroups['17'].fases },
      { label: '6', name: 'De Finale', fases: faseGroups['20'].fases }
    ];

    const nextMedia = getNextMedia();

    const renderCurrentDisplayBox = () => {
      const media = getMediaForFase(currentFase);
      const headingText = getHeadingsSource()[currentFase]?.heading || `Fase ${currentFase}`;
      const motion = getMotionTitle(showIdFromHeadings(selectedSession.headings), currentFase);
      const roundTitle = getRoundTitle(showIdFromHeadings(selectedSession.headings), currentFase);
      const startRoundTitle = (stoppedAt = 0) => {
        if (!roundTitle || roundTitleFase === currentFase) return;
        roundTitleStartAt.current = stoppedAt;
        setRoundTitleFase(currentFase);
      };
      const audioToggle = (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPresenterAudio((prev) => {
            const next = !prev;
            localStorage.setItem('presenter_audio_enabled', String(next));
            if (currentVideoRef.current) {
              currentVideoRef.current.muted = !next;
              currentVideoRef.current.volume = 1;
              if (next && currentVideoRef.current.paused) {
                currentVideoRef.current.play().catch(() => {});
              }
            }
            return next;
          });
        }}
        className={`absolute top-2 right-2 z-50 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider backdrop-blur transition-colors ${
          presenterAudio
            ? 'bg-[#070f29]/80 text-[#fbf4dc] border border-[#36e4e8]/60'
            : 'bg-[#070f29]/80 text-[#ff2d86] border border-[#ff2d86]/70'
        }`}
        title={presenterAudio ? 'Geluid speelt af via MacBook audio-uitgang' : 'Geluid is gedempt'}
      >
        <i className={`h-2 w-2 rounded-full ${presenterAudio ? 'bg-[#36e4e8] shadow-[0_0_8px_#36e4e8]' : 'bg-[#ff2d86]'}`} />
        <span>{presenterAudio ? 'Audio aan' : 'Audio uit'}</span>
      </button>
      );
      return (
        <div className="w-full flex flex-col gap-1.5">
          <div className="font-light text-xs tracking-[0.16em] text-[#ffc857] uppercase" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
            Nu op scherm · <span className="ml-0.5 rounded bg-[#ff2d86] px-1.5 py-0.5 text-[10px] font-medium tracking-widest text-white">LIVE</span>
          </div>
          <div className="relative w-full aspect-[16/9] overflow-hidden rounded-xl border-[2.5px] border-[#ff2d86] bg-[#0a1638] shadow-[0_0_24px_rgba(255,45,134,0.18)]">
            <div className="absolute inset-0 w-full h-full bg-[#0a1638]">
              {motion ? (
                <>
                  {/* Coded motion title; the soundtrack plays here (the display is silent) */}
                  <MotionTitlePlayer
                    key={`${currentFase}-${headingText}`}
                    heading={headingText}
                    look={motion.look}
                    particles={motion.particles}
                    font={motion.font}
                    soundtrackUrl={motion.soundtrackUrl}
                    withAudio={presenterAudio}
                  />
                  {audioToggle}
                </>
              ) : media?.type === 'video' && media.path ? (
                <>
                  <video
                    key={media.path}
                    ref={(el) => {
                      currentVideoRef.current = el;
                      if (el) {
                        el.setAttribute('playsinline', '');
                        el.setAttribute('webkit-playsinline', '');
                        el.setAttribute('autoplay', '');
                        el.setAttribute('muted', '');
                        el.defaultMuted = true;
                        el.muted = !presenterAudio;
                        if (presenterAudio) {
                          el.volume = 1;
                        }
                      }
                    }}
                    src={media.path}
                    className="absolute inset-0 w-full h-full object-contain cursor-pointer"
                    preload="auto"
                    autoPlay
                    muted={!presenterAudio}
                    playsInline
                    onClick={(e) => {
                      const v = e.currentTarget;
                      if (v.paused) v.play().catch(() => {});
                    }}
                    onCanPlay={(e) => {
                      const vid = e.currentTarget;
                      if (presenterAudio) {
                        vid.muted = false;
                        vid.volume = 1;
                        const p = vid.play();
                        if (p && typeof p.catch === 'function') {
                          p.catch(() => {
                            vid.defaultMuted = true;
                            vid.muted = true;
                            vid.setAttribute('muted', '');
                            vid.play().catch(() => {});
                          });
                        }
                      } else {
                        vid.defaultMuted = true;
                        vid.muted = true;
                        vid.volume = 1;
                        if (vid.paused) vid.play().catch(() => {});
                      }
                    }}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      if (presenterAudio) {
                        vid.muted = false;
                        vid.volume = 1;
                        const p = vid.play();
                        if (p && typeof p.catch === 'function') {
                          p.catch(() => {
                            vid.defaultMuted = true;
                            vid.muted = true;
                            vid.setAttribute('muted', '');
                            vid.play().catch(() => {});
                          });
                        }
                      } else {
                        vid.defaultMuted = true;
                        vid.muted = true;
                        vid.volume = 1;
                        if (vid.paused) vid.play().catch(() => {});
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      if (vid.duration > 2 && vid.duration - vid.currentTime < 0.5 && !vid.paused) {
                        vid.pause();
                        startRoundTitle(vid.currentTime);
                      }
                    }}
                    onEnded={(e) => { e.currentTarget.pause(); startRoundTitle(e.currentTarget.currentTime); }}
                    onError={() => {
                      startRoundTitle(7); // no trailer: music from where the title begins (end of the 7.5 s logo trailer)
                      setMediaErrorWarning(`Video kon niet geladen worden in Presenter: ${media.name} (controleer MacBook Media Helper)`);
                    }}
                  />
                  {roundTitle && roundTitleFase === currentFase && (
                    <RoundTitleSequence
                      key={currentFase}
                      label={roundTitle.label}
                      title={roundTitle.title}
                      subtitle={roundTitle.subtitle}
                      musicUrl={roundTitle.musicUrl ? resolveDisplayMedia(roundTitle.musicUrl, mediaOrigin) : ''}
                      musicStartAt={roundTitleStartAt.current}
                      withAudio={presenterAudio}
                    />
                  )}
                  {audioToggle}
                </>
              ) : media?.type === 'image' && media.path ? (
                <img src={media.path} alt={headingText} className="absolute inset-0 w-full h-full object-contain" />
              ) : null}
              {/* Heading overlay */}
              <div className={`absolute top-0 left-0 right-0 flex items-center justify-center px-4 text-center ${motion ? 'hidden' : ''}`} style={{ height: '33%', background: 'linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)' }}>
                <div className="text-white text-lg md:text-xl whitespace-pre-line" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 300, textShadow: '0 2px 8px rgba(0,0,0,0.7)' }}>
                  {formatHeading(headingText)}
                </div>
              </div>
              {/* Fase indicator */}
              <div className="absolute bottom-1.5 right-2.5 z-50 text-[#a99f86] text-xs font-mono">{currentFase}</div>
            </div>
          </div>
        </div>
      );
    };

    const renderNextDisplayBox = (media: { type: 'video' | 'image', path: string, name: string, heading?: string, fase?: string } | null) => {
      return (
        <div className="w-full flex flex-col gap-1.5">
          <div className="font-light text-xs tracking-[0.16em] text-[#ffc857] uppercase" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
            Volgend scherm · → / Flic
          </div>
          <button
            type="button"
            title="Klik of druk op → om door te gaan"
            // Same as pressing → so module steps (e.g. Toon resultaten) still run first
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))}
            className="relative block w-full aspect-[16/9] overflow-hidden rounded-xl border border-[#ffffff22] bg-[#0a1638] text-left transition-colors hover:border-[#ffc857] cursor-pointer"
          >
            {renderNextPreview(media)}
          </button>
        </div>
      );
    };

    return (
      <div className={`h-screen w-screen bg-[#070f29] text-[#fbf4dc] flex flex-col overflow-hidden border-4 transition-colors ${!windowFocused ? 'border-[#ff2d86]' : 'border-transparent'}`} style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
        {!windowFocused && (
          <div
            onClick={() => window.focus()}
            className="fixed top-16 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2 rounded-xl bg-[#ff2d86] border border-white text-white text-xs font-semibold shadow-lg cursor-pointer select-none"
          >
            Venster heeft geen focus — klik hier zodat de Flic-knop (→) werkt
          </div>
        )}
        {mediaErrorWarning && (
          <div
            role="alert"
            className="order-2 shrink-0 mx-[18px] mt-3 rounded-xl border border-[#ff2d86]/70 bg-[#ff2d86]/10 text-[#fbf4dc] text-sm py-2 px-4 flex items-center justify-between gap-3"
          >
            <span><span className="font-semibold text-[#ff2d86] uppercase tracking-wide text-xs mr-2">Media</span>{mediaErrorWarning}</span>
            <button
              type="button"
              onClick={() => setMediaErrorWarning(null)}
              className="px-2.5 py-0.5 rounded-lg border border-[#ffffff22] hover:border-[#ffffff55] text-xs"
            >
              Sluiten
            </button>
          </div>
        )}
        <style dangerouslySetInnerHTML={{ __html: `
          video::-webkit-media-controls { display: none !important; }
          video::-webkit-media-controls-panel { display: none !important; }
          video::-webkit-media-controls-start-playback-button { display: none !important; -webkit-appearance: none !important; opacity: 0 !important; }
          video::-webkit-media-controls-play-button { display: none !important; -webkit-appearance: none !important; opacity: 0 !important; }
          video::-webkit-media-controls-overlay-play-button { display: none !important; -webkit-appearance: none !important; opacity: 0 !important; }
        ` }} />
        {/* Header bar (Pub style): name, version, status pills · clock and actions */}
        <header className="order-1 h-14 shrink-0 px-[18px] flex items-center gap-3.5 min-w-0 overflow-hidden whitespace-nowrap bg-gradient-to-b from-[#0f1d4a] to-[#0a1638] border-b border-[#ffffff14]">
          <span className="font-light tracking-[0.08em] text-[#ffc857] text-lg uppercase truncate max-w-[26vw]" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
            {selectedSession.showname || 'Ranking'}
          </span>
          <span className="hidden lg:inline text-xs font-mono text-[#a99f86] border border-[#ffffff22] rounded-full px-2 py-0.5">{APP_VERSION}</span>

          <div className="ml-auto flex items-center gap-2">
            <a
              href={selectedSession ? `/pre-presenter?session=${encodeURIComponent(selectedSession.id)}` : '/pre-presenter'}
              target="_blank"
              rel="noreferrer"
              title="Kies show & controleer lokale media voor deze sessie"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-gradient-to-b from-[#ffc857] to-[#f2a93b] text-[#070f29]"
            >
              Kies show
            </a>
            {[
              { label: 'Display', href: selectedSession ? `/display?session=${encodeURIComponent(selectedSession.id)}` : '/display' },
              { label: 'Test phones', href: selectedSession ? `/test-phones?code=${encodeURIComponent(selectedSession.id)}` : '/test-phones' },
              { label: 'Jef bots', href: selectedSession ? `/bots?${isJefRehearsal(selectedSession) ? 'session' : 'template'}=${encodeURIComponent(selectedSession.id)}` : '/bots' },
            ].map((l) => (
              <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#16296a] border border-[#ffffff22] hover:border-[#ffc857] transition-colors">
                {l.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => setShowDashboard((v) => !v)}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#16296a] border border-[#ffffff22] hover:border-[#ffc857] transition-colors"
              title="Open live Dashboard (D)"
            >
              Dashboard
            </button>
            <button
              onClick={() => setCurrentView('manage')}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#ffffff22] text-[#a99f86] hover:text-[#fbf4dc] hover:border-[#ffffff55] transition-colors"
            >
              Setup
            </button>
            <span className="ml-2 text-sm font-mono tabular-nums text-[#e9dfc2]">
              {currentTime ? currentTime.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
              <span className="text-[#a99f86]"> | </span>
              <span className="text-[#ffc857]">speeltijd {gameTime}</span>
            </span>
          </div>
        </header>
        {/* Second header row: live status lights (server, wifi, PB, media, phones) */}
        <div className="order-1 h-10 shrink-0 px-[18px] flex items-center gap-2 min-w-0 overflow-hidden whitespace-nowrap bg-[#0a1638] border-b border-[#ffffff14]">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ffc857] mr-1" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>Status</span>
          <span
            data-testid="presenter-sync-badge"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#ffffff0d]"
            title={cueSyncState.lastError ? `Laatste serverfout: ${cueSyncState.lastError}` : 'Lokale MacBook cue-wachtrij status'}
          >
            <i
              className={`w-2 h-2 rounded-full ${
                cueSyncState.lastError || cueSyncState.staleServer
                  ? 'bg-[#ff2d86] shadow-[0_0_8px_#ff2d86]'
                  : cueSyncState.pendingCount > 0 || cueSyncState.syncing
                  ? 'bg-[#ffc857] shadow-[0_0_8px_#ffc857]'
                  : 'bg-[#36e4e8] shadow-[0_0_8px_#36e4e8]'
              }`}
            />
            {cueSyncState.lastError || cueSyncState.staleServer
              ? `Cues offline · ${cueSyncState.pendingCount} wachtend`
              : cueSyncState.pendingCount > 0 || cueSyncState.syncing
              ? `Synct · ${cueSyncState.pendingCount}`
              : 'Cues OK'}
          </span>
          <HealthChip health={health} onOpen={() => setShowDashboard(true)} />
          <span
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#ffffff0d]"
            title={mediaErrorWarning || 'Lokale media (MacBook helper) speelt af'}
          >
            <i className={`w-2 h-2 rounded-full ${mediaErrorWarning ? 'bg-[#ff2d86] shadow-[0_0_8px_#ff2d86]' : 'bg-[#36e4e8] shadow-[0_0_8px_#36e4e8]'}`} />
            {mediaErrorWarning ? 'Media fout' : 'Media OK'}
          </span>
          <button
            type="button"
            onClick={() => void handleTogglePhotoApp()}
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#ffffff0d] hover:bg-[#ffffff18] transition-colors"
            title="Schakel de Foto-app knop op telefoons uit als mobiel bereik in de zaal zwak is"
          >
            <i className={`w-2 h-2 rounded-full ${photoAppDisabled ? 'bg-[#a99f86]' : 'bg-[#36e4e8] shadow-[0_0_8px_#36e4e8]'}`} />
            {photoAppDisabled ? 'Foto uit' : 'Foto aan'}
          </button>
          {voteTelemetry && (
            <span
              data-testid="presenter-vote-telemetry"
              className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${
                voteTelemetry.expected > 0 && voteTelemetry.received >= voteTelemetry.expected
                  ? 'border-[#36e4e8]/60 text-[#36e4e8]'
                  : 'border-[#ffc857]/60 text-[#ffc857]'
              }`}
            >
              <span className="uppercase tracking-wide">{voteTelemetry.label}</span>
              <span className="font-mono tabular-nums">{voteTelemetry.received}/{voteTelemetry.expected || '–'}</span>
              {voteTelemetry.detail && <span className="text-[#a99f86] font-normal">{voteTelemetry.detail}</span>}
            </span>
          )}
          {currentFase === '01/01' && (
            <>
              <button
                onClick={handleResetGameData}
                disabled={isResetting}
                className="text-xs font-semibold px-3 py-1 rounded-lg border border-[#ff2d86]/70 text-[#ff2d86] hover:bg-[#ff2d86]/10 disabled:opacity-50 transition-colors"
                title="Wist spelers, stemmen en stippen van deze sessie (alleen bij 01/01)"
              >
                {isResetting ? 'Resetten…' : 'Reset speldata'}
              </button>
              {resetStatus && <span className="text-xs text-[#36e4e8]">{resetStatus}</span>}
            </>
          )}
        </div>

        {/* Main Workspace (fills 100% of remaining vertical height) */}
        <main className="order-3 flex-1 min-h-0 flex gap-[18px] p-[18px] overflow-hidden">
          {/* Left content area */}
          <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
            {(() => {
              // Finale (20/01)
              if (currentFase === '20/01') {
                const mod = findFaseModule(currentFase);
                if (!mod || !selectedSession) return null;
                const allPlayerNames = teamService.parsePlayerNames(selectedSession.playernames);
                return (
                  <div className="flex-1 min-h-0 h-full rounded-2xl overflow-hidden shadow-2xl">
                    <mod.PresenterView
                      key={mod.stateField || currentFase}
                      faseKey={currentFase}
                      sessionId={selectedSession.id}
                      showId={showIdFromHeadings(selectedSession.headings)}
                      moduleStateJson={mod.stateField ? moduleStates[mod.stateField] : undefined}
                      onModuleStateJson={(json) => { if (mod.stateField) { localWriteTs.current = Date.now(); setModuleStates((prev) => ({ ...prev, [mod.stateField!]: json })); } }}
                      allPlayerNames={allPlayerNames}
                    />
                  </div>
                );
              }

              // Top 3 Questions (10/05..10/13)
              if (currentFase.startsWith('10/') && currentFase !== '10/01') {
                const mod = findFaseModule(currentFase);
                if (!mod || !selectedSession) return null;
                const allPlayerNames = teamService.parsePlayerNames(selectedSession.playernames);
                const media = getMediaForFase(currentFase);
                const heading = getHeadingsSource()[currentFase]?.heading;
                return (
                  <div className="flex-1 min-h-0 h-full overflow-hidden">
                    <mod.PresenterView
                      key={mod.stateField || currentFase}
                      faseKey={currentFase}
                      sessionId={selectedSession.id}
                      showId={showIdFromHeadings(selectedSession.headings)}
                      moduleStateJson={mod.stateField ? moduleStates[mod.stateField] : undefined}
                      onModuleStateJson={(json) => { if (mod.stateField) { localWriteTs.current = Date.now(); setModuleStates((prev) => ({ ...prev, [mod.stateField!]: json })); } }}
                      allPlayerNames={allPlayerNames}
                      heading={heading}
                      mediaUrl={media?.path}
                    />
                  </div>
                );
              }

              // Top 10 Questions (17/05..17/14)
              if (currentFase.startsWith('17/') && currentFase !== '17/01' && currentFase !== '17/02') {
                const mod = findFaseModule(currentFase);
                if (!mod || !selectedSession) return null;
                const allPlayerNames = teamService.parsePlayerNames(selectedSession.playernames);
                return (
                  <div className="flex-1 min-h-0 h-full overflow-hidden">
                    <mod.PresenterView
                      key={mod.stateField || currentFase}
                      faseKey={currentFase}
                      sessionId={selectedSession.id}
                      showId={showIdFromHeadings(selectedSession.headings)}
                      moduleStateJson={mod.stateField ? moduleStates[mod.stateField] : undefined}
                      onModuleStateJson={(json) => { if (mod.stateField) { localWriteTs.current = Date.now(); setModuleStates((prev) => ({ ...prev, [mod.stateField!]: json })); } }}
                      allPlayerNames={allPlayerNames}
                    />
                  </div>
                );
              }

              // Krakende Karakters (13/*)
              if (currentFase.startsWith('13/')) {
                const mod = findFaseModule(currentFase);
                const allPlayerNames = teamService.parsePlayerNames(selectedSession.playernames);
                return (
                  <div className="flex-1 min-h-0 h-full flex flex-col gap-3 overflow-hidden">
                    {mod && (
                      <div className="shrink-0">
                        <mod.PresenterView
                          key={mod.stateField || currentFase}
                          faseKey={currentFase}
                          sessionId={selectedSession.id}
                          showId={showIdFromHeadings(selectedSession.headings)}
                          moduleStateJson={mod.stateField ? moduleStates[mod.stateField] : undefined}
                          onModuleStateJson={(json) => { if (mod.stateField) { localWriteTs.current = Date.now(); setModuleStates((prev) => ({ ...prev, [mod.stateField!]: json })); } }}
                          allPlayerNames={allPlayerNames}
                        />
                      </div>
                    )}
                    <div className="flex-1 min-h-0 grid grid-cols-2 gap-[18px] content-start">
                      {renderCurrentDisplayBox()}
                      {renderNextDisplayBox(nextMedia)}
                    </div>
                  </div>
                );
              }

              // Intro (01/*): clickable step buttons (click or press →) above Current/Next preview
              if (currentFase.startsWith('01/')) {
                const activeIntroIdx = introSteps.findIndex((s) => s.fase === currentFase);
                return (
                  <div className="flex-1 min-h-0 h-full flex flex-col gap-3 overflow-hidden">
                    <div className="shrink-0 rounded-xl bg-[#0f1d4a] border border-[#ffffff14] px-3 py-2.5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-light text-xs uppercase tracking-[0.16em] text-[#ffc857]" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
                          Intro stappen
                        </span>
                        <span className="text-[11px] text-[#a99f86]">
                          Klik een stap of druk op → / ←
                        </span>
                      </div>
                      <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                        {introSteps.map((step, idx) => {
                          const isActive = currentFase === step.fase;
                          const isDone = activeIntroIdx > idx;
                          return (
                            <button
                              key={step.fase}
                              type="button"
                              onClick={() => handlePhaseNavigation(step.fase)}
                              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium uppercase tracking-wider border-2 transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-gradient-to-b from-[#ff2d86] to-[#c8125f] border-white text-white shadow-md'
                                  : `bg-[#0a1638] border-[#ffffff14] text-[#e9dfc2] hover:border-[#ffc857] ${isDone ? 'opacity-55' : ''}`
                              }`}
                            >
                              <span className={`font-mono text-[11px] ${isActive ? 'text-white/80' : 'text-[#ffc857]'}`}>{idx + 1}</span>
                              <span className="truncate">{step.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex-1 min-h-0 grid grid-cols-2 gap-[18px] content-start">
                      {renderCurrentDisplayBox()}
                      {renderNextDisplayBox(nextMedia)}
                    </div>
                  </div>
                );
              }

              // Default: 07/* (Zitten en Staan), 10/01 (Top 3 trailer), 17/01, 17/02
              return (
                <div className="flex-1 min-h-0 grid grid-cols-2 gap-[18px] content-start">
                  {renderCurrentDisplayBox()}
                  {renderNextDisplayBox(nextMedia)}
                </div>
              );
            })()}
          </div>

          {/* Right sidebar (Pub style): Intro with foldable steps, then the rounds; buttons share the height */}
          <aside className="w-[clamp(160px,15vw,220px)] shrink-0 h-full flex flex-col gap-[0.6vh] overflow-hidden">
            {(() => {
              const order = phaseButtons.flatMap((p) => p.fases);
              const curIdx = order.indexOf(currentFase);
              const navBtn = (key: string, label: React.ReactNode, active: boolean | 'group', played: boolean, onClick: () => void, sub = false) => (
                <button
                  key={key}
                  type="button"
                  onClick={onClick}
                  className={`flex-1 min-h-[22px] max-h-10 w-full px-3 rounded-xl text-left font-medium uppercase tracking-wider border-2 transition-colors flex items-center gap-2 cursor-pointer ${
                    sub ? 'text-[11px]' : 'text-[clamp(10px,1.5vh,13px)]'
                  } ${
                    active === 'group'
                      ? 'bg-[#0f1d4a] border-[#ff2d86] text-white'
                      : active
                      ? 'bg-gradient-to-b from-[#ff2d86] to-[#c8125f] border-white text-white shadow-md'
                      : `${sub ? 'bg-[#0a1638]' : 'bg-[#0f1d4a]'} border-[#ffffff14] text-[#e9dfc2] hover:border-[#ffc857] ${played ? 'opacity-55' : ''}`
                  }`}
                >
                  {label}
                </button>
              );
              return phaseButtons.map((phase) => {
                const active = phase.fases.includes(currentFase);
                const played = !active && curIdx > -1 && order.indexOf(phase.fases[phase.fases.length - 1]) < curIdx;
                if (phase.label === '1') {
                  return (
                    <React.Fragment key={phase.label}>
                      <div className="flex gap-1 flex-1 min-h-[22px] max-h-10">
                        {navBtn('intro', <span className="truncate">Intro</span>, active && introOpen ? 'group' : active, played, () => { setIntroOpen(true); handlePhaseNavigation(phase.fases[0]); })}
                        <button
                          type="button"
                          aria-label={introOpen ? 'Intro stappen inklappen' : 'Intro stappen tonen'}
                          aria-expanded={introOpen}
                          onClick={() => setIntroOpen((v) => !v)}
                          className="w-9 shrink-0 rounded-xl border-2 border-[#ffffff22] bg-[#16296a] text-[#ffc857] grid place-items-center text-xs hover:border-[#ffc857] transition-colors cursor-pointer"
                        >
                          <span className={`inline-block transition-transform duration-300 ${introOpen ? 'rotate-180' : ''}`}>▾</span>
                        </button>
                      </div>
                      {introOpen && introSteps.map((step) =>
                        navBtn(step.fase, <span className="truncate">{step.label}</span>, currentFase === step.fase, order.indexOf(step.fase) < curIdx, () => handlePhaseNavigation(step.fase), true)
                      )}
                      <div className="mt-2 font-light text-xs uppercase tracking-[0.14em] text-[#ffc857]" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
                        Rondes
                      </div>
                    </React.Fragment>
                  );
                }
                return navBtn(
                  phase.label,
                  <>
                    <span className={`font-mono ${active ? 'text-white/80' : 'text-[#ffc857]'}`}>{phase.label}</span>
                    <span className="truncate">{phase.name}</span>
                  </>,
                  active,
                  played,
                  () => handlePhaseNavigation(phase.fases[0])
                );
              });
            })()}
          </aside>
        </main>
        {showDashboard && (
          <DashboardOverlay
            session={selectedSession}
            health={health}
            currentFase={currentFase}
            gameTime={gameTime}
            mediaOrigin={mediaOrigin}
            photoAppDisabled={photoAppDisabled}
            cueSyncState={cueSyncState}
            voteTelemetry={voteTelemetry}
            onClose={() => setShowDashboard(false)}
          />
        )}
      </div>
    );
  };

  const renderSessionDetails = () => {
    if (!selectedSession) return null;

    const playerNames = teamService.parsePlayerNames(selectedSession.playernames);
    const savedVariant = safeJsonParse<{ _variant?: string; _joinMode?: string }>(selectedSession.headings)?._variant;
    const isDiyModeActive = isDiyJoinMode(selectedSession);
    const handleSelectJoinMode = async (mode: 'diy' | 'roster') => {
      if (!selectedSession) return;
      try {
        const parsed = safeJsonParse<Record<string, unknown>>(selectedSession.headings) || {};
        const nextHeadings = JSON.stringify({ ...parsed, _joinMode: mode });
        const res = await fetch('/api/session-state', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: selectedSession.id, data: { headings: nextHeadings } }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.session) {
            setSelectedSession(json.session);
          } else {
            setSelectedSession((prev) => (prev ? { ...prev, headings: nextHeadings } : prev));
          }
          broadcastSessionPatch(selectedSession.id, { headings: nextHeadings });
        }
      } catch (err) {
        console.error('Failed to update join mode:', err);
      }
    };
    const activeVariant = getShowVariant(savedVariant, typeof window !== 'undefined' ? window.location.hostname : undefined);
    const showChoices: { id: ShowVariantId; label: string; description: string }[] = listShowPacks().map((p) => ({
      id: p.id,
      label: p.name,
      description: p.branding === 'creepy' ? 'Creepy Ranking thema' : `Klassieke Ranking (${p.id})`,
    }));

    return (
      <div className="bg-white rounded-lg shadow-md p-6" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
        <fieldset disabled={isSavingVariant} className="mb-6 border-b border-gray-200 pb-5" aria-describedby="show-selection-status">
          <legend className="text-xl font-bold text-[#0A1752]">Kies je show</legend>
          <p className="mt-1 text-sm text-gray-500">Kies de show voor deze sessie. Je keuze wordt automatisch opgeslagen.</p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {showChoices.map(({ id, label, description }) => {
              const selected = activeVariant.id === id;
              return (
                <label key={id} className={`relative flex items-center gap-3 rounded-xl border-2 p-4 transition-colors focus-within:ring-2 focus-within:ring-[#0A1752] focus-within:ring-offset-2 ${isSavingVariant ? 'cursor-wait opacity-60' : 'cursor-pointer'} ${selected ? 'border-[#0A1752] bg-[#0A1752]/5' : 'border-gray-200 bg-white hover:border-gray-400'}`}>
                  <input type="radio" name="show-variant" value={id} checked={selected} onChange={() => handleSelectShowVariant(id)} className="sr-only" />
                  <span className="text-3xl" aria-hidden="true">{SHOW_VARIANTS[id].badgeEmoji}</span>
                  <span className="flex-1">
                    <span className="block text-xl font-bold text-[#0A1752]">{label}</span>
                    <span className="block text-sm text-gray-500">{description}</span>
                  </span>
                  {selected && <span className="text-sm font-bold text-[#0A1752]" aria-hidden="true">✓ Gekozen</span>}
                </label>
              );
            })}
          </div>
          <p id="show-selection-status" role="status" aria-live="polite" className="mt-2 min-h-5 text-sm text-[#0A1752]">{variantSaveStatus}</p>
        </fieldset>
        <div className="mb-6 border-b border-gray-200 pb-5">
          <div className="text-lg font-bold text-[#0A1752]">Aanmeld-modus spelers</div>
          <p className="mt-0.5 text-sm text-gray-500">Kies hoe spelers zich aanmelden op hun telefoon (werkt direct voor alle rondes).</p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void handleSelectJoinMode('diy')}
              className={`flex items-center gap-3 rounded-xl border-2 p-3.5 text-left transition-colors cursor-pointer ${
                isDiyModeActive ? 'border-[#0A1752] bg-[#0A1752]/5' : 'border-gray-200 bg-white hover:border-gray-400'
              }`}
            >
              <span className="text-2xl" aria-hidden="true">📱</span>
              <span className="flex-1">
                <span className="block text-base font-bold text-[#0A1752]">Zelf naam invullen (zoals Pub)</span>
                <span className="block text-xs text-gray-500">Spelers typen hun voornaam en krijgen automatisch een gebalanceerd team</span>
              </span>
              {isDiyModeActive && <span className="text-sm font-bold text-[#0A1752]">✓ Actief</span>}
            </button>
            <button
              type="button"
              onClick={() => void handleSelectJoinMode('roster')}
              className={`flex items-center gap-3 rounded-xl border-2 p-3.5 text-left transition-colors cursor-pointer ${
                !isDiyModeActive ? 'border-[#0A1752] bg-[#0A1752]/5' : 'border-gray-200 bg-white hover:border-gray-400'
              }`}
            >
              <span className="text-2xl" aria-hidden="true">📋</span>
              <span className="flex-1">
                <span className="block text-base font-bold text-[#0A1752]">Vaste namenlijst (Excel)</span>
                <span className="block text-xs text-gray-500">Spelers kiezen hun teamnummer en tikken hun naam aan uit de lijst</span>
              </span>
              {!isDiyModeActive && <span className="text-sm font-bold text-[#0A1752]">✓ Actief</span>}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Show Naam:</label>
              {showNameSaveStatus && <span className="text-xs font-bold text-green-600 animate-fade-in">{showNameSaveStatus}</span>}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={sessionShowName}
                onChange={(e) => setSessionShowName(e.target.value)}
                className="text-2xl font-bold text-gray-900 border border-gray-300 rounded-lg px-3 py-1 bg-white hover:border-[#0A1752] focus:border-[#0A1752] focus:ring-2 focus:ring-[#0A1752]/20 outline-none transition-all min-w-[260px]"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                placeholder="Voer show naam in"
              />
              <button
                onClick={handleSaveShowName}
                className="bg-[#0A1752] hover:bg-[#0A1752]/90 text-white text-sm font-semibold px-3.5 py-1.5 rounded-lg transition-colors shadow-sm"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                title="Sla show naam op in PocketBase"
              >
                Opslaan
              </button>
              <span className="text-gray-500 text-sm ml-2">({selectedSession.city || 'Stad'})</span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <a href={`/bots?${isJefRehearsal(selectedSession) ? 'session' : 'template'}=${encodeURIComponent(selectedSession.id)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-indigo-600 px-4 py-3 font-bold text-white">🤖 Jef bots</a>
            <button
              onClick={handleResetGameData}
              disabled={isResetting}
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-lg font-bold transition-colors border border-white text-base shadow-sm"
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              title="Wist alle aangemelde spelers (blauwe stippen op display) en stemmen"
            >
              {isResetting ? 'Resetting...' : '🗑️ Reset Game Data'}
            </button>
            {resetStatus && (
              <span className="text-sm font-bold text-green-600 animate-fade-in">{resetStatus}</span>
            )}
            <button
              onClick={handleStartRankingGame}
              disabled={isSavingVariant}
              className="bg-[#0A1752] text-white px-6 py-3 rounded-lg hover:bg-[#0A1752]/90 transition-colors font-bold text-lg disabled:opacity-50 disabled:cursor-wait"
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
            >
              Start Ranking game
            </button>
            <button
              onClick={handleBackToList}
              disabled={isSavingVariant}
              className="bg-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-400 transition-colors"
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
            >
              ← Back to List
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-[#0A1752]/10 rounded-lg p-2 text-center">
            <div className="text-2xl font-bold text-[#0A1752]" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>{selectedSession.nr_players}</div>
            <div className="text-sm text-gray-600" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>Players</div>
          </div>
          <div className="bg-[#0A1752]/10 rounded-lg p-2 text-center">
            <div className="text-2xl font-bold text-[#0A1752]" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>{selectedSession.nr_teams}</div>
            <div className="text-sm text-gray-600" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>Teams</div>
          </div>
          <div className="bg-purple-50 rounded-lg p-2 text-center">
            <div className="text-2xl font-bold text-purple-600" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>{playerNames.length}</div>
            <div className="text-sm text-gray-600" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>Named Players</div>
          </div>
          <div className="bg-pink-50 rounded-lg p-2 text-center">
            <div className="text-2xl font-bold text-pink-600" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>Active</div>
            <div className="text-sm text-gray-600" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>Status</div>
          </div>
        </div>

        {selectedSession.teamname && (
          <div className="mb-4">
            <h3 className="font-semibold text-gray-900 mb-2" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>Team Name</h3>
            <p className="text-gray-700 bg-gray-50 rounded-lg p-3" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>{selectedSession.teamname}</p>
          </div>
        )}





        {/* Player Management Card */}
        <div className="mb-6 bg-gray-50 border border-gray-200 rounded-xl p-5 shadow-sm">
          <div className="flex flex-wrap justify-between items-center gap-4 mb-4 pb-3 border-b border-gray-200">
            <div>
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                👥 Spelerslijst Beheer
                <span className="text-sm font-normal text-gray-500">({playerItems.length} spelers)</span>
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Pas namen aan, verwijder spelers of voeg nieuwe toe. Klik op &quot;Spelerslijst Opslaan&quot; om te synchroniseren.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {playerSaveStatus && (
                <span className="text-sm font-bold text-green-600 animate-fade-in">{playerSaveStatus}</span>
              )}
              <button
                onClick={handleSavePlayers}
                disabled={isSavingPlayers}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-lg font-bold text-sm transition-all shadow-sm flex items-center gap-2"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              >
                💾 {isSavingPlayers ? 'Bezig met opslaan...' : 'Spelerslijst Opslaan'}
              </button>
            </div>
          </div>

          {/* Add Player Bar */}
          <div className="flex flex-wrap items-center gap-2 mb-4 p-3 bg-white rounded-lg border border-gray-200">
            <span className="text-sm font-semibold text-gray-700">Nieuwe speler:</span>
            <input
              type="text"
              value={newPlayerName}
              onChange={(e) => setNewPlayerName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddPlayer(); }}
              placeholder="Spelersnaam..."
              className="flex-1 min-w-[160px] px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:ring-2 focus:ring-[#0A1752] focus:border-[#0A1752] outline-none"
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
            />
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-500">Team:</span>
              <select
                value={newPlayerTeam}
                onChange={(e) => setNewPlayerTeam(Number(e.target.value))}
                className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              >
                {Array.from({ length: selectedSession.nr_teams || 4 }, (_, i) => i + 1).map((t) => (
                  <option key={t} value={t}>Team {t}</option>
                ))}
              </select>
            </div>
            <button
              onClick={handleAddPlayer}
              className="bg-[#0A1752] hover:bg-[#0A1752]/90 text-white text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors shadow-sm"
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
            >
              + Toevoegen
            </button>
          </div>

          {/* Team Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            <button
              onClick={() => setActiveTeamFilter('all')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-colors ${activeTeamFilter === 'all'
                ? 'bg-[#0A1752] text-white shadow-sm'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
            >
              Alle ({playerItems.length})
            </button>
            {Array.from({ length: selectedSession.nr_teams || 4 }, (_, i) => i + 1).map((t) => {
              const count = playerItems.filter(p => p.team === t).length;
              return (
                <button
                  key={t}
                  onClick={() => setActiveTeamFilter(t)}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition-colors ${activeTeamFilter === t
                    ? 'bg-[#0A1752] text-white shadow-sm'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                  style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                >
                  Team {t} ({count})
                </button>
              );
            })}
          </div>

          {/* Player Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-[380px] overflow-y-auto p-1 bg-white rounded-lg border border-gray-200">
            {playerItems
              .filter(p => activeTeamFilter === 'all' || p.team === activeTeamFilter)
              .map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 p-2 bg-gray-50 hover:bg-gray-100 rounded-lg border border-gray-200 transition-colors"
                >
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <select
                      value={p.team}
                      onChange={(e) => handlePlayerTeamChange(p.id, Number(e.target.value))}
                      className="px-1.5 py-0.5 text-xs font-bold bg-[#0A1752] text-white rounded cursor-pointer border-none outline-none"
                      style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                      title="Wijzig team"
                    >
                      {Array.from({ length: selectedSession.nr_teams || 4 }, (_, i) => i + 1).map((t) => (
                        <option key={t} value={t}>T{t}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => handlePlayerNameChange(p.id, e.target.value)}
                      className="w-full px-2 py-1 text-sm font-semibold text-gray-900 bg-white border border-gray-300 rounded focus:border-[#0A1752] focus:ring-1 focus:ring-[#0A1752] outline-none"
                      style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                    />
                  </div>
                  <button
                    onClick={() => handleDeletePlayer(p.id)}
                    className="text-gray-400 hover:text-red-600 hover:bg-red-50 p-1.5 rounded transition-colors text-sm"
                    title="Verwijder speler"
                  >
                    🗑️
                  </button>
                </div>
              ))}
            {playerItems.length === 0 && (
              <div className="col-span-full text-center py-6 text-gray-400 text-sm">
                Geen spelers in deze lijst. Voeg er een toe met de balk hierboven.
              </div>
            )}
          </div>
        </div>

        {/* JSON Heading Editor */}
        <div className="mb-6 bg-gray-50 rounded-lg p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold text-gray-900" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>JSON Heading Dashboard</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => saveHeadings({ updateMotherfile: false })}
                className="bg-gray-700 text-white px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                title="Save only to this show (PocketBase)"
              >
                Save This Show Only
              </button>
              <button
                onClick={() => saveHeadings({ updateMotherfile: true })}
                className="bg-[#0A1752] text-white px-4 py-2 rounded-lg hover:bg-[#0A1752]/90 transition-colors"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                title="Save to this show and update global motherfile"
              >
                Save Global (Motherfile)
              </button>
            </div>
          </div>

          {saveBanner && (
            <div className="mb-3 rounded border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
              {saveBanner}
            </div>
          )}

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
              Current Fase Group:
            </label>
            <select
              value={getCurrentFaseGroup()}
              onChange={(e) => {
                const selectedGroup = e.target.value;
                const firstFase = faseGroups[selectedGroup as keyof typeof faseGroups]?.fases[0] || '01/01';
                setCurrentFase(firstFase);
              }}
              className="w-64 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#0A1752] focus:border-[#0A1752] text-gray-900"
              style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', color: '#111827' }}
            >
              {Object.entries(faseGroups).map(([key, group]) => (
                <option key={key} value={key}>
                  Fase {key} - {group.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            {getFilteredFases().map((fase) => {
              // Detect if this is the first fase of a group (trailer slot) — groups 2+ only
              const groupPrefix = fase.split('/')[0];
              const isFirstInGroup = fase.endsWith('/01') && groupPrefix !== '01';
              const mediaLabel = isFirstInGroup ? '🎬 Trailer:' : 'Media:';

              return (
                <div key={fase} className={`bg-white rounded-lg p-3 border ${isFirstInGroup ? 'border-purple-300 bg-purple-50' : ''}`}>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div className="md:col-span-3">
                      <label className="block text-sm font-medium text-gray-700 mb-1" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                        {fase} - Heading Text:
                      </label>
                      <input
                        type="text"
                        value={editingHeadings[fase]?.heading || ''}
                        onChange={(e) => handleHeadingUpdate(fase, e.target.value, editingHeadings[fase]?.image)}
                        className="w-full px-2 py-1 border border-gray-300 rounded focus:ring-2 focus:ring-[#0A1752] focus:border-[#0A1752] text-sm text-gray-900"
                        style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', color: '#111827' }}
                        placeholder="Enter heading text"
                      />
                    </div>
                    <div className="md:col-span-1">
                      <label className={`block text-sm font-medium mb-1 ${isFirstInGroup ? 'text-purple-700 font-bold' : 'text-gray-700'}`} style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                        {mediaLabel}
                      </label>
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingHeadings[fase]?.image || ''}
                            onChange={(e) => handleHeadingUpdate(fase, editingHeadings[fase]?.heading || '', e.target.value)}
                            className="w-full px-2 py-1 border border-gray-300 rounded focus:ring-2 focus:ring-[#0A1752] focus:border-[#0A1752] text-sm text-gray-900"
                            style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', color: '#111827' }}
                            placeholder={isFirstInGroup ? 'trailer.mp4' : 'video.mp4 or image.jpg'}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>


      </div>
    );
  }; // end of renderSessionDetails

  return (
    <div className="min-h-screen bg-gray-100 p-0" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
      <div className="fixed z-[9999] text-[#a99f86]/60 text-[11px]" style={{ fontFamily: 'monospace', bottom: '10px', left: '22px' }}>{APP_VERSION} | fase: {currentFase} | PB: {pbStatus}</div>
      <div className="w-full">
        {currentView === 'list' && (
          <div className="min-h-screen flex items-center justify-center">
            {initialLoading ? (
              <div className="text-center text-gray-600 text-lg font-semibold">Sessie laden…</div>
            ) : (
              <button
                onClick={() => setCurrentView('create')}
                className="bg-[#0A1752] text-white px-6 py-3 rounded-lg hover:bg-[#0A1752]/90 transition-colors font-semibold"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              >
                + Create New Session
              </button>
            )}
          </div>
        )}

        {currentView === 'create' && (
          <RankingSessionForm
            onSessionCreated={handleSessionCreated}
            onCancel={() => setCurrentView(selectedSession ? 'manage' : 'list')}
          />
        )}

        {currentView === 'manage' && renderSessionDetails()}

        {currentView === 'game' && isClient && renderGameInterface()}
      </div>
    </div>
  );
}
