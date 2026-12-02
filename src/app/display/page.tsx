'use client';

import { showIdFromHeadings, getShowPack, getMotionTitle, getRoundTitle } from '../../../rankingengine/packs.ts';
import RoundTitleSequence from '@/components/common/RoundTitleSequence';
import MotionTitlePlayer from '@/components/motion/MotionTitlePlayer';
import { useSyncActiveShow } from '../../../rankingengine/activeShow.ts';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import DisplayVideo from '@/components/common/DisplayVideo';
import { ShowIntroduction } from '@/show/branding';
import { rankingService, teamService, motherfileService, faseService } from '@/lib/pocketbase';
import { RankingSession } from '@/types';
import '@/modules/fases/auto-register';
import { FASES, findFaseModule } from '@/modules/fases';
import { safeJsonStr } from '@/lib/jsonUtils';
import { ShowTrailerTitle } from '@/show/branding';
import { subscribeToLocalSessionSync, broadcastMediaAlert } from '@/lib/localDisplaySync';
import { reconcileDisplaySession, extractCueVersion } from '@/lib/cueSync.mjs';
import { resolveDisplayMedia, useDisplayMediaOrigin } from '@/lib/displayMedia';
import { useSingleFlightPoll } from '@/lib/useSingleFlightPoll';
import { isJefRehearsal } from '@/show/rehearsal.mjs';

const APP_VERSION = "v9.4.54";

interface PlayersByTeam {
  [teamNumber: number]: string[];
}

function ZittenDisplayCounters({ sessionId, faseKey }: { sessionId?: string; faseKey?: string }) {
  const [tallies, setTallies] = useState({ red: 0, blue: 0 });

  useEffect(() => {
    // Instantly reset tallies to zero on each new slide
    setTallies({ red: 0, blue: 0 });
  }, [sessionId, faseKey]);

  const pollTallies = useCallback(async (signal: AbortSignal) => {
    try {
      const p = new URLSearchParams();
      if (sessionId) {
        p.set('sessionId', sessionId);
        p.set('session_id', sessionId);
      }
      if (faseKey) p.set('fase', faseKey);
      const res = await fetch(`/api/zitten-vote?${p.toString()}`, { signal });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setTallies({ red: data.red || 0, blue: data.blue || 0 });
        }
      }
    } catch {}
  }, [sessionId, faseKey]);

  useSingleFlightPoll(pollTallies, 1000, { enabled: !!sessionId && !!faseKey, timeoutMs: 5000 });

  return (
    <>
      {/* Bottom Left: Red Rounded Square - doubled size, no text */}
      <div
        className="fixed bottom-6 left-6 z-[60] flex items-center justify-center w-16 h-16 md:w-20 md:h-20 rounded-2xl text-white select-none shadow-[0_0_25px_rgba(220,38,38,0.8)] border-2 border-red-400/80 transition-all duration-300 pointer-events-none"
        style={{
          background: 'linear-gradient(135deg, #e53e3e 0%, #c53030 50%, #742a2a 100%)',
          backdropFilter: 'blur(10px)',
        }}
      >
        <span className="text-2xl md:text-3xl font-black font-mono leading-none drop-shadow-md">
          {tallies.red}
        </span>
      </div>

      {/* Bottom Right: Blue Rounded Square - doubled size, no text */}
      <div
        className="fixed bottom-6 right-6 z-[60] flex items-center justify-center w-16 h-16 md:w-20 md:h-20 rounded-2xl text-white select-none shadow-[0_0_25px_rgba(37,99,235,0.8)] border-2 border-blue-400/80 transition-all duration-300 pointer-events-none"
        style={{
          background: 'linear-gradient(135deg, #3182ce 0%, #2b6cb0 50%, #1a365d 100%)',
          backdropFilter: 'blur(10px)',
        }}
      >
        <span className="text-2xl md:text-3xl font-black font-mono leading-none drop-shadow-md">
          {tallies.blue}
        </span>
      </div>
    </>
  );
}

export default function DisplayPage() {
  const [currentSession, setCurrentSession] = useState<RankingSession | null>(null);
  const activeShowId = useSyncActiveShow(currentSession?.headings);
  const mediaOrigin = useDisplayMediaOrigin();
  const isCreepy = getShowPack(activeShowId).branding === 'creepy';
  const [playersByTeam, setPlayersByTeam] = useState<PlayersByTeam>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isMounted, setIsMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gameCode, setGameCode] = useState<string>('');
  const [playbackWarning, setPlaybackWarning] = useState<string | null>(null);
  // Fase whose logo trailer has finished, so its round title is showing
  const [roundTitleFase, setRoundTitleFase] = useState<string | null>(null);
  // Re-entering a round replays its trailer before the title
  useEffect(() => { setRoundTitleFase(null); }, [currentSession?.current_fase]);
  const [sessionMismatchId, setSessionMismatchId] = useState<string | null>(null);
  const [currentMedia, setCurrentMedia] = useState<
    | null
    | { url: string; name: string; type: 'video' | 'image'; fallbackLocalUrl?: string }
  >(null);


  // const [needsInteraction, setNeedsInteraction] = useState(false);
  const [userEnabledSound, setUserEnabledSound] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const soundUnlockedRef = useRef(false); // Ref to avoid stale closure in event listeners
  const lockedSessionId = useRef<string | null>(null);
  const currentSessionRef = useRef<RankingSession | null>(null);
  const [motherMeta, setMotherMeta] = useState<{ collection: string; recordId: string; baseUrl: string } | null>(null);
  const [moduleStates, setModuleStates] = useState<Record<string, string>>({});
  const [pollDebug, setPollDebug] = useState({ count: 0, lastPbFase: '?', error: '' });

  const forceUnlockAudio = useCallback(() => {
    // Display is permanently muted per architecture (audio plays via Presenter MacBook to speakers)
    try {
      localStorage.removeItem('ranking_sound_unlocked');
      sessionStorage.removeItem('soundUnlocked');
    } catch {}
  }, []);

  useEffect(() => {
    currentSessionRef.current = currentSession;
  }, [currentSession]);

  // Sync module states from session on load / session change
  useEffect(() => {
    if (!currentSession) return;
    const newStates: Record<string, string> = {};
    Object.values(FASES).forEach((mod) => {
      const sf = mod.stateField;
      if (!sf) return;

      const str = safeJsonStr((currentSession as Record<string, unknown>)[sf]);
      if (str) newStates[sf] = str;
    });
    setModuleStates((prev) => ({ ...prev, ...newStates }));
  }, [currentSession]);

  // Get team assignments from prefixed player names (rock-solid approach)
  const getTeamAssignments = (session: RankingSession): PlayersByTeam => {
    // Add fallback for missing or empty playernames
    if (!session.playernames || session.playernames.trim() === '') {
      console.log('No player names found in session');
      return {};
    }

    try {
      const playerNames = teamService.parsePlayerNames(session.playernames);
      if (playerNames.length === 0) {
        console.log('No valid player names after parsing');
        return {};
      }

      return teamService.generateTeamAssignments(playerNames, session.nr_teams || 1);
    } catch (error) {
      console.error('Error generating team assignments:', error);
      return {};
    }
  };

  // Load the most recent session and distribute players
  const loadSessionData = useCallback(async () => {
    const fetchSessionApi = async (url: string, attempts = 2, timeoutMs = 6000): Promise<{ session: RankingSession; stale?: boolean }> => {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
          clearTimeout(timer);
          if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            throw new Error(errBody?.error || `HTTP ${response.status}`);
          }
          const json = await response.json();
          if (!json?.session) {
            throw new Error('Geen sessiegegevens ontvangen.');
          }
          return { session: json.session as RankingSession, stale: Boolean(json.stale) };
        } catch (err) {
          clearTimeout(timer);
          lastErr = err;
          if (attempt + 1 < attempts) {
            await new Promise((resolve) => setTimeout(resolve, 600));
          }
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('Failed to load session data');
    };

    try {
      setIsLoading(true);
      setError(null);

      const explicitSession = new URLSearchParams(window.location.search).get('session');
      if (explicitSession) {
        const { session } = await fetchSessionApi(`/api/session-state?id=${encodeURIComponent(explicitSession)}`);
        lockedSessionId.current = session.id;
        setSessionMismatchId(null);
        setCurrentSession(session);
        localCueVersionRef.current = Math.max(localCueVersionRef.current, extractCueVersion(session));
        setPlayersByTeam(getTeamAssignments(session));
        setGameCode(session.id);
        return;
      }

      // Prefer cached Next.js session API first (never hit PocketBase directly from browser unless API is unreachable).
      // Never auto-reset joined_players on reload — resets must be explicit presenter actions.
      try {
        const { session, stale } = await fetchSessionApi('/api/session-state?id=latest');
        setCurrentSession(session);
        localCueVersionRef.current = Math.max(localCueVersionRef.current, extractCueVersion(session));
        setPlayersByTeam(getTeamAssignments(session));
        setGameCode(session.id);
        if (stale) {
          setPollDebug((prev) => ({
            ...prev,
            lastPbFase: `${session.current_fase || '?'}(stale)`,
          }));
        }
        return;
      } catch (apiErr) {
        console.warn('[Display] /api/session-state?id=latest unavailable, falling back to direct PocketBase:', apiErr);
      }

      // Fallback to direct PocketBase only if the Next.js API route itself is unreachable
      const sessions = (await rankingService.getAllSessions()).filter(session => !isJefRehearsal(session));
      if (sessions.length === 0) {
        setError('No active sessions found');
        return;
      }

      const latestShallow = sessions[0] as unknown as RankingSession;
      let resolvedSession: RankingSession = latestShallow;
      try {
        resolvedSession = (await rankingService.getSessionById(latestShallow.id)) as unknown as RankingSession;
      } catch {
        resolvedSession = latestShallow;
      }
      setCurrentSession(resolvedSession);
      localCueVersionRef.current = Math.max(localCueVersionRef.current, extractCueVersion(resolvedSession));
      setPlayersByTeam(getTeamAssignments(resolvedSession));
      setGameCode(resolvedSession.id);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fullscreen functionality
  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  useEffect(() => {
    setIsMounted(true);
    loadSessionData();

    // Display is permanently muted per architecture (audio exclusively via Presenter MacBook)
    try {
      localStorage.removeItem('ranking_sound_unlocked');
      sessionStorage.removeItem('soundUnlocked');
    } catch {}

    // Keyboard controls
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') {
        toggleFullScreen();
      }
      if (e.key === 'r' || e.key === 'R') {
        loadSessionData();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [loadSessionData, forceUnlockAudio]);

  const localCueVersionRef = useRef<number>(0);

  // Subscribe to instant local presenter sync (0 ms latency over BroadcastChannel / localStorage)
  useEffect(() => {
    const unsubscribe = subscribeToLocalSessionSync((payload) => {
      const current = currentSessionRef.current;
      if (current?.id && payload.sessionId && current.id !== payload.sessionId) {
        setSessionMismatchId(payload.sessionId);
        return;
      }
      setSessionMismatchId(null);
      if (typeof payload.cueVersion === 'number' && payload.cueVersion > localCueVersionRef.current) {
        localCueVersionRef.current = payload.cueVersion;
      }
      setCurrentSession((prev) => {
        if (!prev) return null;
        if (prev.id && payload.sessionId && prev.id !== payload.sessionId) return prev;
        return { ...prev, ...payload.patch };
      });
    });
    return () => unsubscribe();
  }, []);

  // Poll session state via single-flight cached server proxy using monotonic cueVersion reconciliation (no 4s rollback!)
  const pollSession = useCallback(async (signal: AbortSignal) => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const targetId = urlParams.get('session') || lockedSessionId.current || 'latest';

      const res = await fetch(`/api/session-state?id=${targetId}`, { signal });
      if (!res.ok) return;
      const body = await res.json();
      const fresh = body?.session;
      const isStale = Boolean(body?.stale);
      if (!fresh) return;

      const freshFase = fresh.current_fase || '?';
      setPollDebug((prev) => ({
        ...prev,
        count: prev.count + 1,
        lastPbFase: `${freshFase}${isStale ? '(stale)' : ''}`,
        error: '',
      }));

      setCurrentSession((prev) => {
        const { session: reconciled, acceptedCueVersion } = reconcileDisplaySession(
          prev,
          fresh,
          localCueVersionRef.current,
          { stale: isStale }
        );
        localCueVersionRef.current = acceptedCueVersion;

        if (!prev) return reconciled;
        if (reconciled.id !== prev.id) {
          console.log(`[Display] Switched to new active game session: ${reconciled.id}`);
          setGameCode(reconciled.id);
          setPlayersByTeam(getTeamAssignments(reconciled));
          setSessionMismatchId(null);
          return reconciled;
        }
        if (reconciled.playernames !== prev.playernames || reconciled.nr_teams !== prev.nr_teams) {
          setPlayersByTeam(getTeamAssignments(reconciled));
        }
        if (
          reconciled.current_fase === prev.current_fase &&
          reconciled.headings === prev.headings &&
          reconciled.playernames === prev.playernames &&
          reconciled.nr_teams === prev.nr_teams &&
          JSON.stringify(reconciled.teamleaders) === JSON.stringify((prev as Record<string, unknown>).teamleaders) &&
          JSON.stringify((reconciled as Record<string, unknown>).joined_players) ===
            JSON.stringify((prev as Record<string, unknown>).joined_players)
        ) {
          let changed = false;
          Object.values(FASES).forEach((mod) => {
            const sf = mod.stateField;
            if (!sf) return;
            if (
              JSON.stringify((reconciled as Record<string, unknown>)[sf]) !==
              JSON.stringify((prev as Record<string, unknown>)[sf])
            ) {
              changed = true;
            }
          });
          if (!changed) return prev;
        }
        return reconciled;
      });
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== 'AbortError') {
        setPollDebug((prev) => ({ ...prev, error: String(e) }));
      }
    }
  }, []);

  useSingleFlightPoll(pollSession, 1500, { timeoutMs: 8000 });

  // Compute current media whenever session/current_fase or motherMeta changes
  useEffect(() => {
    if (!currentSession) return;
    const headings = faseService.parseHeadings(currentSession.headings || '{}');
    const faseKey = currentSession.current_fase as string | undefined;
    if (!faseKey) {
      setCurrentMedia(null);
      return;
    }
    const item = headings[faseKey];
    let fileName = item?.image?.trim() || '';



    const resolveMedia = (name: string) => {
      if (!name) return '';
      const rawUrl = motherfileService.fileUrl(name, showIdFromHeadings(currentSession.headings));
      return resolveDisplayMedia(rawUrl, mediaOrigin);
    };

    if (!fileName) {
      setPlaybackWarning(null);
      setCurrentMedia(null);
      return;
    }

    const rawFallbackUrl = motherfileService.fileUrl(fileName, showIdFromHeadings(currentSession.headings));
    const mediaUrl = resolveMedia(fileName);
    const isVideo = /(\.mp4|\.mov|\.avi|\.m4v|\.webm)$/i.test(mediaUrl || fileName);

    setPlaybackWarning(null);
    setCurrentMedia({ url: mediaUrl, name: fileName, type: isVideo ? 'video' : 'image', fallbackLocalUrl: rawFallbackUrl });

  }, [currentSession, mediaOrigin]);

  // Removed mute state syncing; videos play with sound by default

  // Universal Pink Milk QR code (same printed QR used across Pub, Bingo, and Ranking via pinkmilk.eu/phone/)
  const UNIVERSAL_JOIN_URL = 'https://www.pinkmilk.eu/phone/';
  const UNIVERSAL_QR_IMAGE = '/teamx-join-3070cf2.png';
  const activeJoinCode = (gameCode || currentSession?.id || '').trim();
  const joinUrl = UNIVERSAL_JOIN_URL;
  const qrCodeUrl = UNIVERSAL_QR_IMAGE;

  // Only show media overlay if there's a file
  const allowMediaOverlay = true;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-yellow-400 via-pink-500 to-purple-600 flex items-center justify-center">
        <div className="text-center text-white">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white mx-auto mb-4"></div>
          <p className="text-xl">Loading game data...</p>
        </div>
      </div>
    );
  }

  if (error || !currentSession) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-yellow-400 via-pink-500 to-purple-600 flex items-center justify-center">
        <div className="text-center text-white">
          <p className="text-xl mb-4">{error || 'No session data available'}</p>
          <button
            onClick={loadSessionData}
            className="bg-white text-purple-600 px-6 py-2 rounded-lg font-semibold hover:bg-gray-100 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Version badge + Session Mismatch Warning (shown on all paths)
  const mismatchBanner = sessionMismatchId && sessionMismatchId !== currentSession?.id ? (
    <div
      role="alert"
      data-testid="display-session-mismatch"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[9999] bg-amber-600/95 border-2 border-amber-200 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-2xl flex items-center gap-3"
    >
      <span>
        ⚠️ Sessie-mismatch: Presenter bedient <code className="font-mono">{sessionMismatchId.slice(0, 8)}</code> terwijl Display op{' '}
        <code className="font-mono">{currentSession.id.slice(0, 8)}</code> staat
      </span>
      <button
        type="button"
        onClick={() => {
          window.location.href = `/display?session=${encodeURIComponent(sessionMismatchId)}`;
        }}
        className="px-3 py-1 rounded-lg bg-white text-amber-950 text-xs font-black hover:bg-amber-50 cursor-pointer"
      >
        Koppel aan Presenter
      </button>
    </div>
  ) : null;

  const versionBadge = (
    <>
      {mismatchBanner}
      <div className="fixed z-[9999] text-white/50 text-xs" style={{ fontFamily: 'monospace', bottom: '10px', left: '50%', transform: 'translateX(-50%)' }}>
        {APP_VERSION} | sessie: {currentSession?.id?.slice(0, 6) || '?'} | fase: {currentSession?.current_fase || '?'} | poll#{pollDebug.count} pb:{pollDebug.lastPbFase} {pollDebug.error ? '❌' + pollDebug.error : ''}
      </div>
    </>
  );

  // Render logging removed to reduce console spam

  // Render module DisplayView if a registered fase module matches the current fase
  if (currentSession?.current_fase) {
    let mod = findFaseModule(currentSession.current_fase);

    // Display explicitly skips rendering early phases or trailers if configured
    if (mod && currentSession.current_fase) {
      const [group, subStr] = currentSession.current_fase.split('/');
      const subNum = parseInt(subStr, 10);
      const modSub = parseInt(mod.key.split('/')[1], 10);

      if (mod.skipTrailer && subNum === 1) {
        mod = undefined;
      } else if (subNum < modSub) {
        mod = undefined;
      }
    }

    // Render module if it has a DisplayView AND either:
    // - no stateField required, OR state exists, OR this is NOT the trailer slot (*/01)
    // - for 20/01 (De Finale), it is the main endgame module itself (not a trailer), so always render
    const isTrailerSlot = currentSession.current_fase.endsWith('/01') && currentSession.current_fase !== '20/01';
    const stateReady = !mod?.stateField || !!moduleStates[mod.stateField];
    if (mod?.DisplayView && (stateReady || !isTrailerSlot || currentSession.current_fase === '20/01')) {
      const headingsJson = currentSession.headings || '{}';
      const heading = faseService.getCurrentHeading(headingsJson, currentSession.current_fase) || '';
      const imageName = faseService.getCurrentImage(headingsJson, currentSession.current_fase) || '';
      const showId = showIdFromHeadings(headingsJson);
      const mediaUrl = imageName ? resolveDisplayMedia(motherfileService.fileUrl(imageName, showId), mediaOrigin) : '';
      const ModDisplay = mod.DisplayView;
      const allPlayerNames = currentSession.playernames ? teamService.parsePlayerNames(currentSession.playernames) : [];
      console.log(`[Display ${APP_VERSION}] Rendering module`, mod.title, 'for', currentSession.current_fase);
      return (
        <>
          <ModDisplay
            faseKey={currentSession.current_fase}
            sessionId={currentSession.id}
            moduleStateJson={mod.stateField ? moduleStates[mod.stateField] : undefined}
            heading={heading}
            mediaUrl={mediaUrl}
            showId={showId}
            allPlayerNames={allPlayerNames}
          />
          {versionBadge}
        </>
      );
    }
  }

  console.log(`[Display ${APP_VERSION}] Falling through to media overlay for fase`, currentSession?.current_fase);
  // Coded motion-graphic title instead of the fase video (display is silent; sound plays on the presenter)
  const motionTitle = getMotionTitle(activeShowId, currentSession?.current_fase);
  // Round opener: shared logo trailer, then the round title built in code
  const roundTitle = getRoundTitle(activeShowId, currentSession?.current_fase);
  const showRoundTitle = !!roundTitle && roundTitleFase === currentSession?.current_fase;
  return (
    <div className={`min-h-screen relative overflow-hidden ${isCreepy ? 'bg-[#07060a] bg-gradient-to-br from-[#0c0817] via-[#140822] to-[#1a0802] text-white' : 'bg-gradient-to-br from-yellow-400 via-pink-500 to-purple-600'}`} style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        video::-webkit-media-controls { display: none !important; }
        video::-webkit-media-controls-panel { display: none !important; }
        video::-webkit-media-controls-start-playback-button { display: none !important; -webkit-appearance: none !important; opacity: 0 !important; }
        video::-webkit-media-controls-play-button { display: none !important; -webkit-appearance: none !important; opacity: 0 !important; }
        video::-webkit-media-controls-overlay-play-button { display: none !important; -webkit-appearance: none !important; opacity: 0 !important; }
      ` }} />
      {versionBadge}

      {/* Media overlay: plays current fase video/image when available */}
      {currentMedia && currentMedia.url && allowMediaOverlay && (
        <div
          className="fixed inset-0 z-50 bg-black cursor-default"

        >
          {motionTitle ? (
            <MotionTitlePlayer
              key={`${activeShowId}-${currentSession?.current_fase}`}
              heading={faseService.parseHeadings(currentSession?.headings || '{}')[currentSession?.current_fase || '']?.heading || ''}
              look={motionTitle.look}
              particles={motionTitle.particles}
              font={motionTitle.font}
            />
          ) : currentMedia.type === 'video' ? (
            <>
              <DisplayVideo
                key={currentMedia.url}
                src={currentMedia.url}
                className="relative w-full h-full object-contain"
                freezeBeforeEnd={0.5}
                onFrozen={() => {
                  if (roundTitle) setRoundTitleFase(currentSession?.current_fase || null);
                }}
                onPlaying={() => {
                  setPlaybackWarning(null);
                  broadcastMediaAlert({
                    sessionId: currentSession?.id,
                    fase: currentSession?.current_fase,
                    src: currentMedia.url,
                    kind: 'recovered',
                    message: '',
                  });
                }}
                onPlaybackBlocked={() => {
                  const msg = `Autoplay geblokkeerd op Display (${currentMedia.name}) — klik eenmaal op het Display-venster`;
                  setPlaybackWarning(msg);
                  broadcastMediaAlert({
                    sessionId: currentSession?.id,
                    fase: currentSession?.current_fase,
                    src: currentMedia.url,
                    kind: 'autoplay-blocked',
                    message: msg,
                  });
                }}
                onError={(detail) => {
                  // No trailer video left to try: go straight to the round title
                  const willRetry = !!currentMedia.fallbackLocalUrl && currentMedia.url !== currentMedia.fallbackLocalUrl;
                  if (roundTitle && !willRetry) setRoundTitleFase(currentSession?.current_fase || null);
                  const msg = detail || `Media kon niet geladen worden op Display: ${currentMedia.name} (controleer MacBook Media Helper)`;
                  setPlaybackWarning(msg);
                  broadcastMediaAlert({
                    sessionId: currentSession?.id,
                    fase: currentSession?.current_fase,
                    src: currentMedia.url,
                    kind: 'load-error',
                    message: msg,
                  });
                  setCurrentMedia((cm) =>
                    cm?.fallbackLocalUrl && cm.url !== cm.fallbackLocalUrl
                      ? { ...cm, url: cm.fallbackLocalUrl }
                      : cm
                  );
                }}
              />
              {roundTitle && showRoundTitle && (
                <RoundTitleSequence
                  key={currentSession?.current_fase}
                  label={roundTitle.label}
                  title={roundTitle.title}
                  subtitle={roundTitle.subtitle}
                />
              )}
            </>
          ) : (
            <img
              src={currentMedia.url}
              alt={currentMedia.name}
              className="w-full h-full object-contain"
              onError={() => {
                const msg = `Afbeelding niet gevonden op Display: ${currentMedia.name}`;
                setPlaybackWarning(msg);
                broadcastMediaAlert({
                  sessionId: currentSession?.id,
                  fase: currentSession?.current_fase,
                  src: currentMedia.url,
                  kind: 'load-error',
                  message: msg,
                });
              }}
            />
          )}
          {playbackWarning && (
            <div
              role="alert"
              className="fixed top-4 right-4 z-[9999] bg-red-700/95 border-2 border-red-300 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-2xl max-w-md"
            >
              ⚠️ {playbackWarning}
            </div>
          )}
          {/* Heading overlay: animated spooky overlay for trailers (xx/01), top center for normal fases */}
          {roundTitle ? null : currentSession?.current_fase?.endsWith('/01') ? (
            <ShowTrailerTitle
              faseKey={currentSession.current_fase}
              customHeading={faseService.parseHeadings(currentSession?.headings || '{}')[currentSession.current_fase]?.heading}
            />
          ) : (() => {
            // "Zitten en staan" = groep 07, Krakende = groep 13 no headings here per request.
            // 01/04-01/06: heading only on phones, not on display.
            if (currentSession?.current_fase?.startsWith('07/') || currentSession?.current_fase?.startsWith('13/') || currentSession?.current_fase?.startsWith('20/')) return null;
            if (['01/04', '01/05', '01/06'].includes(currentSession?.current_fase || '')) return null;

            const headings = faseService.parseHeadings(currentSession?.headings || '{}');
            const headingText = headings[currentSession?.current_fase || '']?.heading || '';
            return headingText ? (
              <div
                className="absolute left-0 right-0 flex items-center justify-center px-8 text-center top-[100px]"
                style={{
                  background: 'linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)',
                  paddingTop: '20px',
                  paddingBottom: '40px',
                }}
              >
                <h1
                  className="text-white font-light whitespace-pre-line"
                  style={{ textShadow: '0 3px 16px rgba(0,0,0,0.8)', fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 300, fontSize: '10rem' }}
                >
                  {headingText}
                </h1>
              </div>
            ) : null;
          })()}
        </div>
      )}

      {/* Zitten en Staan Counter Rectangles on Display - NOT on trailer (07/01) */}
      {currentSession?.current_fase?.startsWith('07/') && currentSession.current_fase !== '07/01' && (
        <ZittenDisplayCounters sessionId={currentSession.id} faseKey={currentSession.current_fase} />
      )}

      {currentSession?.current_fase?.startsWith('01/') && (
        <>
          <ShowIntroduction
            showname={currentSession.showname}
            city={currentSession.city}
            qrCodeUrl={qrCodeUrl}
            joinUrl={joinUrl}
            shortCode={activeJoinCode.slice(0, 6)}
          />

          <div className="relative z-10 w-full px-4 py-8">

            {/* Teams Display - Single Row Layout */}
            <div className="flex justify-center items-start overflow-hidden w-full px-2">
              {Array.from({ length: currentSession.nr_teams }, (_, index) => {
                const maxPlayersInAnyTeam = currentSession.nr_teams
                  ? Math.max(...Array.from({ length: currentSession.nr_teams }).map((_, i) => (playersByTeam[i + 1] || []).length))
                  : 1;
                const teamNumber = index + 1;
                let teamPlayers = playersByTeam[teamNumber] || [];

                // Find top player for highlighting (with alphabetical tie-breaker)
                let highestVotes = 0;
                let topPlayer = '';

                try {
                  const teamVotes = ((currentSession.teamleaders as Record<string, Record<string, number>> | null)?.[`team_${teamNumber}`]) || {};

                  teamPlayers.forEach(p => {
                    const v = teamVotes[p] || 0;
                    if (v > highestVotes) {
                      highestVotes = v;
                      topPlayer = p;
                    } else if (v === highestVotes && highestVotes > 0) {
                      if (p < topPlayer) topPlayer = p;
                    }
                  });

                  if (highestVotes === 0) topPlayer = '';

                } catch (e) {
                  console.error('Failed to parse team leader votes');
                }

                return (
                  <div
                    key={teamNumber}
                    className="flex flex-col items-center flex-shrink-0"
                    style={{
                      width: `calc((100vw - 2rem) / ${currentSession.nr_teams})`,
                      maxWidth: 'none',
                      padding: '0 4px'
                    }}
                  >
                    {/* Team Circle with crisp show-matched ring */}
                    <div
                      className={`rounded-full flex items-center justify-center mb-2.5 shadow-[0_6px_22px_rgba(0,0,0,0.45)] ${
                        isCreepy ? 'bg-[#1a0526]' : 'bg-white'
                      }`}
                      style={{
                        width: `min(100px, calc((100vw - 6rem) / ${currentSession.nr_teams}))`,
                        height: `min(100px, calc((100vw - 6rem) / ${currentSession.nr_teams}))`,
                        border: isCreepy
                          ? '6px solid #f97316'
                          : activeShowId === 'christmas'
                          ? '6px solid #facc15'
                          : '6px solid #ff2d86',
                        minWidth: '60px',
                        minHeight: '60px'
                      }}
                    >
                      <span
                        className={`font-extrabold ${isCreepy ? 'text-orange-400' : 'text-[#0A1752]'}`}
                        style={{
                          fontSize: `min(2.6rem, calc((100vw - 12rem) / ${currentSession.nr_teams} * 0.38))`
                        }}
                      >
                        {teamNumber}
                      </span>
                    </div>

                    {/* Player Names — dynamic height ensuring entire view and subheading fit on screen */}
                    {(() => {
                      const playerCount = Math.max(maxPlayersInAnyTeam, 1);
                      const gapPx = 10;
                      // Each slot is capped at 68px or fits within 48vh so everything stays on screen
                      const slotHeight = Math.min(68, Math.floor((48 * (typeof window !== 'undefined' ? window.innerHeight : 900) / 100) / playerCount));

                      // Build a sorted index map: only sort by votes if in teamleader fase or votes exist
                      const teamVotes = ((currentSession.teamleaders as Record<string, Record<string, number>> | null)?.[`team_${teamNumber}`]) || {};
                      const hasAnyVotes = Object.values(teamVotes).some(v => v > 0);

                      const sortedPlayers = (hasAnyVotes || currentSession.current_fase === '01/07')
                        ? [...teamPlayers].sort((a, b) => {
                            const votesA = teamVotes[a] || 0;
                            const votesB = teamVotes[b] || 0;
                            if (votesB !== votesA) return votesB - votesA;
                            if (a === topPlayer) return -1;
                            if (b === topPlayer) return 1;
                            return a.localeCompare(b);
                          })
                        : [...teamPlayers]; // Keep original team order during onboarding!

                      const slotMap: Record<string, number> = {};
                      sortedPlayers.forEach((p, i) => slotMap[p] = i);

                      // Set of player names that have joined via their phone (normalized for robust matching)
                      const joinedRaw = (currentSession as Record<string, unknown>)?.joined_players;
                      const joinedList: string[] = Array.isArray(joinedRaw)
                        ? (joinedRaw as string[])
                        : (typeof joinedRaw === 'object' && joinedRaw !== null
                            ? Object.keys(joinedRaw as Record<string, unknown>)
                            : []);
                      const joinedSet = new Set<string>(joinedList.map(n => String(n).trim().toLowerCase()));

                      return (
                        <div
                          className="relative w-full px-1"
                          style={{ height: `${playerCount * slotHeight}px` }}
                        >
                          {teamPlayers.map((player) => {
                            const isLeader = player === topPlayer && highestVotes > 0;
                            const isJoined = joinedSet.has(player.trim().toLowerCase());
                            const targetSlot = slotMap[player] ?? 0;
                            const originalSlot = teamPlayers.indexOf(player);
                            const slotDiff = targetSlot - originalSlot;

                            return (
                              <div
                                key={player}
                                className={`absolute left-1 right-1 rounded-lg text-center border-2 border-white shadow-[0_4px_14px_rgba(0,0,0,0.4)] overflow-hidden flex items-center justify-center ${
                                  isLeader
                                    ? 'bg-gradient-to-r from-[#f59e0b] via-[#fde047] to-[#f59e0b] text-[#0A1752] z-10 font-bold'
                                    : isCreepy
                                    ? 'bg-gradient-to-r from-[#1e0438] via-[#4c1d95] to-[#1e0438] text-white'
                                    : activeShowId === 'christmas'
                                    ? 'bg-gradient-to-r from-[#061233] via-[#173a8a] to-[#061233] text-white'
                                    : 'bg-gradient-to-r from-[#0c0a36] via-[#312e81] to-[#0c0a36] text-white'
                                }`}
                                style={{
                                  fontFamily: 'Barlow Semi Condensed, sans-serif',
                                  fontWeight: isLeader ? 700 : 500,
                                  fontSize: `min(28px, calc(${slotHeight}px * 0.46))`,
                                  height: `${slotHeight - gapPx}px`,
                                  padding: '0 8px',
                                  lineHeight: '1',
                                  top: `${originalSlot * slotHeight}px`,
                                  transform: `translateY(${slotDiff * slotHeight}px)`,
                                  transition: 'transform 1.2s cubic-bezier(0.4, 0, 0.2, 1), background 1s ease, box-shadow 1s ease',
                                  boxShadow: isLeader ? '0 0 26px rgba(253, 224, 71, 0.75)' : undefined,
                                }}
                              >
                                <span className="block truncate w-full px-2" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}>
                                  {isLeader && <span className="mr-2" style={{
                                    display: 'inline-block',
                                    animation: isLeader ? 'crownReveal 1s ease-out' : 'none'
                                  }}>👑</span>}
                                  {player}
                                </span>

                                {/* Glowing orange dot in lower right corner when player has joined via phone */}
                                {isJoined && (
                                  <span
                                    className="absolute bottom-2 right-2 w-[8px] h-[8px] rounded-full bg-orange-400 shadow-[0_0_8px_#f97316]"
                                    title={`${player} is ingelogd`}
                                  />
                                )}
                              </div>
                            );
                          })}

                          {/* Empty slots if team has fewer players */}
                          {teamPlayers.length === 0 && (
                            <div className="bg-gray-200 text-gray-500 px-2 py-1 rounded-lg text-center italic border-2 border-gray-300 text-sm" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}>
                              No players yet
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>

            {/* Subheading under the rectangles */}
            <div className="w-full text-center mt-6 mb-2 z-20">
              <h2
                className="text-2xl md:text-3xl text-white tracking-wide drop-shadow-md"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}
              >
                Iedereen in het juiste team!
              </h2>
            </div>
          </div>
        </>
      )}

      {/* Keyboard hints */}
      <div className="fixed bottom-6 left-6 z-20 text-white/40 text-xs space-y-1 pointer-events-none">
        <p>Press &apos;F&apos; for fullscreen</p>
        <p>Press &apos;R&apos; to refresh</p>
        <p>Press &apos;→&apos; / &apos;←&apos; to navigate fases</p>
      </div>
    </div>
  );
}
