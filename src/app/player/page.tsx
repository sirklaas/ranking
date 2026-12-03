'use client';

import { showIdFromHeadings } from '../../../rankingengine/packs.ts';
import { useSyncActiveShow } from '../../../rankingengine/activeShow.ts';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image';
import { findSessionForCode } from '@/show/sessionSelection.mjs';
import { rankingService, teamService, faseService, motherfileService, MotherfileFases } from '@/lib/pocketbase';
import '@/modules/fases/auto-register';
import { FASES, findFaseModule } from '@/modules/fases';
import { safeJsonStr } from '@/lib/jsonUtils';
import { useSingleFlightPoll } from '@/lib/useSingleFlightPoll';
import { buildUniversalPhotoAppUrl } from '@/lib/photoAppUrl';
import { isDiyJoinMode } from '@/lib/diyJoinCore.mjs';
import { PHONE_BG, PHONE_FONT, PhoneHeader, applyPreviewBg, setPhoneIdentity, ph } from '@/components/phone/phoneTheme';

const APP_VERSION = 'v9.4.55';

function getPlayerStorageKey(baseKey: string): string {
  if (typeof window === 'undefined') return baseKey;
  const slot = new URLSearchParams(window.location.search).get('slot');
  return slot ? `${baseKey}_slot${slot}` : baseKey;
}

// Local-only stage preview (/player?previewFase=10/05&slot=…): pins the phone to one fase,
// reads the live session (module states) but never writes to it. Used by /phone-stages.
function getPreviewFase(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('previewFase');
}
function withPreviewFase<T extends { current_fase?: string; headings?: unknown }>(s: T): T {
  const f = getPreviewFase();
  if (!f) return s;
  // previewShow=standard|christmas|halloween pins the show look as well
  const show = new URLSearchParams(window.location.search).get('previewShow');
  let headings = s.headings;
  if (show) {
    try {
      const obj = typeof headings === 'string' ? JSON.parse(headings || '{}') : { ...((headings as object) || {}) };
      headings = JSON.stringify({ ...obj, _variant: show });
    } catch {
      headings = JSON.stringify({ _variant: show });
    }
  }
  return { ...s, current_fase: f, headings };
}

interface RankingSession {
  id: string;
  gamename: string;
  city: string;
  playernames: string;
  nr_teams: number;
  nr_players: number;
  photocircle: string;
  headings: string; // JSON string for fase headings
  current_fase: string; // Current fase (e.g., "01/00")
  [key: string]: unknown;
}

// Extracted TypewriterHeading to avoid re-definition on every render
const TypewriterHeading = ({ lines, visible, animate, onStart, onDone }: { lines: string[]; visible: boolean; animate: boolean; onStart?: () => void; onDone?: () => void }) => {
  const [displayedLines, setDisplayedLines] = useState<string[]>([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(0);
  const [currentCharIndex, setCurrentCharIndex] = useState(0);
  const [isTyping, setIsTyping] = useState(true);
  const [hasAnimated, setHasAnimated] = useState(false);
  const [lastLines, setLastLines] = useState<string[]>([]);

  useEffect(() => {
    // Do not reset on visibility changes; only re-run when lines actually change.
    if (!visible) {
      return;
    }

    // Check if lines have actually changed
    const linesChanged = JSON.stringify(lines) !== JSON.stringify(lastLines);

    // If lines changed, reset animation
    if (linesChanged) {
      setLastLines(lines);
      if (animate) {
        if (onStart) onStart();
        setDisplayedLines([]);
        setCurrentLineIndex(0);
        setCurrentCharIndex(0);
        setIsTyping(true);
        setHasAnimated(false);
      } else {
        setDisplayedLines(lines);
        setIsTyping(false);
        setHasAnimated(true);
      }
      return;
    }

    // If already animated or animation disabled, just show the complete text
    if (hasAnimated || !animate) {
      setDisplayedLines(lines);
      setIsTyping(false);
      return;
    }

    if (currentLineIndex >= lines.length) {
      setIsTyping(false);
      setHasAnimated(true);
      if (onDone) onDone();
      return;
    }

    const currentLine = lines[currentLineIndex];
    if (currentCharIndex <= currentLine.length) {
      const timer = setTimeout(() => {
        setDisplayedLines(prev => {
          const newLines = [...prev];
          newLines[currentLineIndex] = currentLine.slice(0, currentCharIndex);
          return newLines;
        });
        setCurrentCharIndex(prev => prev + 1);
      }, 50); // Typewriter speed

      return () => clearTimeout(timer);
    } else {
      // Move to next line
      const timer = setTimeout(() => {
        setCurrentLineIndex(prev => prev + 1);
        setCurrentCharIndex(0);
      }, 300); // Pause between lines

      return () => clearTimeout(timer);
    }
  }, [visible, currentLineIndex, currentCharIndex, hasAnimated, lastLines, lines, animate, onStart, onDone]);

  return (
    <div
      className={`transition-opacity duration-1000 ${visible ? 'opacity-100' : 'opacity-0'
        }`}
    >
      {displayedLines.map((line, index) => (
        <div key={index} className="text-[30px] font-normal text-white text-center leading-tight [text-shadow:0_2px_10px_rgba(80,20,0,0.45)]"
          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 400 }}>
          {line}
          {index === currentLineIndex && isTyping && (
            <span className="animate-pulse">|</span>
          )}
        </div>
      ))}
    </div>
  );
};

// Memoized version
const MemoTypewriterHeading = React.memo(
  TypewriterHeading,
  (prevProps, nextProps) => (
    JSON.stringify(prevProps.lines) === JSON.stringify(nextProps.lines) && prevProps.visible === nextProps.visible && prevProps.animate === nextProps.animate
  )
);

export default function PlayerPage() {
  const [teamNumber, setTeamNumber] = useState('');
  const [currentSession, setCurrentSession] = useState<RankingSession | null>(null);
  useSyncActiveShow(currentSession?.headings);
  useEffect(() => applyPreviewBg(), []);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [showTeamInfo, setShowTeamInfo] = useState(false);
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);
  const [selectedPlayerName, setSelectedPlayerName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

  // Player onboarding flow states
  const [currentPhase, setCurrentPhase] = useState<'intro' | 'team' | 'team_wait' | 'name' | 'intro_step' | 'teamleader' | 'complete'>('team');
  const [, setPlayerData] = useState<{ teamNumber: string, playerName: string } | null>(null);
  const [votedTeamLeader, setVotedTeamLeader] = useState<string | null>(null);
  const [leaderVoteStatus, setLeaderVoteStatus] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');
  const [pendingLeaderName, setPendingLeaderName] = useState<string | null>(null);
  const [leaderVoteError, setLeaderVoteError] = useState<string | null>(null);
  const [joinStatus, setJoinStatus] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');
  const [pendingJoinName, setPendingJoinName] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [diyNameInput, setDiyNameInput] = useState('');
  const [diyDuplicate, setDiyDuplicate] = useState<{ existingName: string; existingTeam: number } | null>(null);
  const [diySuffix, setDiySuffix] = useState('');
  const lastJoinReconcileRef = useRef<number>(0);
  const isDiyMode = isDiyJoinMode(currentSession);
  const [mobileDataAcked, setMobileDataAcked] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<'ok' | 'stale' | 'offline'>('ok');
  const lastEtagRef = useRef<string>('');
  const clientIdRef = useRef<string>(
    typeof window !== 'undefined'
      ? Math.random().toString(36).slice(2, 10)
      : 'ssr'
  );
  const consecutivePollErrorsRef = useRef<number>(0);

  // Dynamic heading states
  const [currentHeading, setCurrentHeading] = useState<string[]>([]);
  const [headingVisible, setHeadingVisible] = useState(true);
  const [motherfile, setMotherfile] = useState<MotherfileFases | null>(null);
  const fadeDurationMs = 1000; // 1s fade for heading transitions

  // Generic module states (keyed by stateField name)
  const [moduleStates, setModuleStates] = useState<Record<string, string>>({});

  // Ensure teamMembers is kept in sync with teamNumber and session player names
  useEffect(() => {
    if (teamNumber && currentSession?.playernames) {
      const playerNames = teamService.parsePlayerNames(currentSession.playernames);
      const teamAssignments = teamService.generateTeamAssignments(playerNames, currentSession.nr_teams || 1);
      const members = teamAssignments[parseInt(teamNumber)] || [];
      setTeamMembers(members);
    }
  }, [teamNumber, currentSession?.playernames, currentSession?.nr_teams]);

  // Follow presenter lead during intro fases (01/01 to 01/07) and auto-switch to game when leaving 01
  useEffect(() => {
    if (!currentSession?.current_fase) return;
    const fase = currentSession.current_fase;

    if (fase === '01/01') {
      if (selectedPlayerName) {
        // Signed-up player (also after a reload): show the "Je zit in" card
        if (currentPhase !== 'name') {
          setCurrentPhase('name');
        }
      } else if (teamNumber) {
        // Player confirmed team on 01/01 -> show waiting screen (no names to accidentally double-click)
        if (currentPhase !== 'team_wait') {
          setCurrentPhase('team_wait');
        }
      } else {
        if (currentPhase !== 'team') {
          setCurrentPhase('team');
        }
      }
    } else if (fase === '01/02' || fase === '01/03') {
      if (selectedPlayerName) {
        // Signed-up player (also after a reload): show the "Je zit in" card
        if (currentPhase !== 'name') {
          setCurrentPhase('name');
        }
      } else if (teamNumber) {
        // Quizmaster asks "Wat is jouw naam?" -> unlock name selection!
        if (currentPhase !== 'name') {
          setCurrentPhase('name');
        }
      } else {
        if (currentPhase !== 'team') {
          setCurrentPhase('team');
        }
      }
    } else if (fase === '01/04' || fase === '01/05' || fase === '01/06') {
      setCurrentPhase('intro_step');
    } else if (fase === '01/07') {
      setCurrentPhase('teamleader');
    } else {
      // Game phases (07/*, 10/*, 13/*, 17/*, 20/*)
      setCurrentPhase('complete');
    }
  }, [currentSession?.current_fase, teamNumber, selectedPlayerName, currentPhase]);

  // Load session from server API (RAM cached) with PB fallback
  useEffect(() => {
    const loadSessionData = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get('code');

        if (!code) {
          // Fast path: load latest session via server RAM cache
          try {
            const res = await fetch('/api/session-state?id=latest');
            if (res.ok) {
              const data = await res.json();
              if (data?.session) {
                setSessionError(null);
                setCurrentSession(withPreviewFase(data.session as unknown as RankingSession));
                return;
              }
            }
          } catch {
            // fallback to direct PB
          }
        }

        const sessions = await rankingService.getAllSessions();
        const selectedSession = findSessionForCode(sessions, code);
        if (!selectedSession) {
          setSessionError(code ? 'Deze showcode is niet gevonden. Scan de juiste QR-code opnieuw.' : 'Er is geen actieve show gevonden.');
          return;
        }
        setSessionError(null);
        setCurrentSession(withPreviewFase(selectedSession as unknown as RankingSession));
      } catch (error) {
        console.error('Failed to load session data (PocketBase):', error);
      }
    };
    loadSessionData();
  }, []);

  // Load headings from session data (motherfile API was removed)
  useEffect(() => {
    if (!currentSession) return;
    try {
      const headingsJson = (currentSession.headings as string) || '{}';
      const parsed = faseService.parseHeadings(headingsJson);
      if (Object.keys(parsed).length > 0) {
        setMotherfile(parsed);
      } else {
        // Fallback to built-in defaults
        setMotherfile(faseService.parseHeadings(faseService.createDefaultHeadings()));
      }
    } catch (err) {
      console.error('Error parsing session headings:', err);
      setMotherfile({
        '01/01': { heading: 'In welk team zit je?' },
        '01/02': { heading: 'Wat is jouw naam?' },
        '01/03': { heading: 'Wat is jouw naam?' }
      });
    }
  }, [currentSession]);

  // Hook for test phones auto-login and real player localStorage persistence
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);

      // Support quick URL reset (?reset, ?reset=1, ?reset=true) for testing
      if (params.has('reset')) {
        console.log('[Player] Quick reset triggered via URL parameter (?reset)');
        try {
          localStorage.removeItem(getPlayerStorageKey('rankingPlayerData'));
          localStorage.removeItem(getPlayerStorageKey('rankingSessionId'));
          localStorage.removeItem('krakende_pos_choice');
          localStorage.removeItem('krakende_neg_choice');
          localStorage.removeItem('me_player_data');
        } catch (e) {
          console.warn('[Player] Error clearing localStorage:', e);
        }
        setTeamNumber('');
        setSelectedPlayerName('');
        setTeamMembers([]);
        setShowTeamInfo(false);
        setVotedTeamLeader(null);
        setCurrentPhase('team');

        // Remove ?reset parameter from URL cleanly without page reload
        params.delete('reset');
        const remainingQuery = params.toString() ? `?${params.toString()}` : '';
        window.history.replaceState({}, '', `${window.location.pathname}${remainingQuery}`);
        setIsInitializing(false);
        return;
      }

      const testName = params.get('testName');
      const testTeam = params.get('testTeam');
      if (testName && testTeam) {
        setTeamNumber(testTeam);
        setSelectedPlayerName(testName);
        setShowTeamInfo(true);
        // Phase follows from the current fase (effect above), like a restored player
        setIsInitializing(false);
        return; // Skip localStorage for test accounts
      }

      // Load real player from localStorage (skipped on 01/01 so phone always starts fresh)
      const isFase0101 =
        currentSession?.current_fase === '01/01' &&
        (!isDiyMode || !String(currentSession?.playernames || '').trim());
      if (isFase0101) {
        try {
          localStorage.removeItem(getPlayerStorageKey('rankingPlayerData'));
          localStorage.removeItem('krakende_pos_choice');
          localStorage.removeItem('krakende_neg_choice');
          localStorage.removeItem('me_player_data');
        } catch (e) {}
      }

      const savedStr = isFase0101 ? null : localStorage.getItem(getPlayerStorageKey('rankingPlayerData'));
      let currentPlayerData = null;

      if (savedStr) {
        try {
          currentPlayerData = JSON.parse(savedStr);
          if (currentPlayerData.teamNumber) {
            setTeamNumber(String(currentPlayerData.teamNumber));
          }
          if (currentPlayerData.playerName) {
            setSelectedPlayerName(currentPlayerData.playerName);
          }
          if (currentPlayerData.playerName && currentPlayerData.teamNumber) {
            // The phase follows from the current fase (effect above); forcing 'complete' here
            // overrode the "Je zit in" card after a reload during 01/01–01/03
            setShowTeamInfo(true);
          }
        } catch (e) { }
      }

      // Ensure persistent unique playerId (UUID-like)
      if (!currentPlayerData?.playerId) {
        const newId = Math.random().toString(36).substring(2, 11) + Date.now().toString(36);
        const data = { ...currentPlayerData, playerId: newId };
        localStorage.setItem(getPlayerStorageKey('rankingPlayerData'), JSON.stringify(data));
      }
      // Finished loading session state from localStorage
      setIsInitializing(false);
    }
  }, [currentSession?.current_fase]);

  // Effect to handle session change invalidation and automatic 01/01 reset
  useEffect(() => {
    if (!currentSession || typeof window === 'undefined') return;

    // Auto-clear player data whenever on 01/01 (in DIY mode, only clear if the presenter wiped playernames)
    const shouldClearOn0101 =
      currentSession.current_fase === '01/01' &&
      (!isDiyMode || !String(currentSession.playernames || '').trim());
    if (shouldClearOn0101) {
      try {
        localStorage.removeItem(getPlayerStorageKey('rankingPlayerData'));
        localStorage.removeItem('krakende_pos_choice');
        localStorage.removeItem('krakende_neg_choice');
        localStorage.removeItem('me_player_data');
      } catch (e) {}
      if (currentPhase === 'complete' || selectedPlayerName) {
        setTeamNumber('');
        setSelectedPlayerName('');
        setTeamMembers([]);
        setShowTeamInfo(false);
        setJoinStatus('idle');
        setDiyDuplicate(null);
        setCurrentPhase('team');
      }
    }

    const lastSessionId = localStorage.getItem(getPlayerStorageKey('rankingSessionId'));
    if (lastSessionId && lastSessionId !== currentSession.id) {
      console.log('New game session detected. Clearing player data.');
      localStorage.removeItem(getPlayerStorageKey('rankingPlayerData'));
      lastEtagRef.current = '';
      setTeamNumber('');
      setSelectedPlayerName('');
      setTeamMembers([]);
      setShowTeamInfo(false);
      setCurrentPhase('team');
    }
    localStorage.setItem(getPlayerStorageKey('rankingSessionId'), currentSession.id);

    // Check per-session 4G/5G welcome screen acceptance so mid-show refresh goes straight back to gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('testName') || params.get('previewAck')) {
      setMobileDataAcked(true);
    } else {
      const ackKey = getPlayerStorageKey(`rankingMobileDataAck_${currentSession.id}`);
      setMobileDataAcked(localStorage.getItem(ackKey) === '1');
    }
  }, [currentSession?.id, currentSession?.current_fase, currentPhase]);

  const handleConfirmMobileData = () => {
    if (currentSession?.id && typeof window !== 'undefined') {
      try {
        const ackKey = getPlayerStorageKey(`rankingMobileDataAck_${currentSession.id}`);
        localStorage.setItem(ackKey, '1');
      } catch {}
    }
    setMobileDataAcked(true);
  };

  // Track which heading keys have animated, so we never animate the same content twice
  const animatedKeysRef = useRef<Set<string>>(new Set());
  const startedKeysRef = useRef<Set<string>>(new Set());
  const [currentHeadingKey, setCurrentHeadingKey] = useState<string>('');
  const [welcomePopupFadingOut, setWelcomePopupFadingOut] = useState(false);

  // Update heading when phase or motherfile changes – guard to avoid redundant updates
  const lastHeadingRef = useRef<string>('');
  useEffect(() => {
    if (!motherfile) return;
    // For onboarding phases, use fixed text
    let faseKey = '';
    if (currentPhase === 'intro') faseKey = ''; // Handled manually
    if (currentPhase === 'team') faseKey = ''; // Handled manually
    if (currentPhase === 'name') faseKey = ''; // Handled manually
    if (currentPhase === 'teamleader') faseKey = ''; // Handled manually

    if (!faseKey && currentPhase === 'complete' && currentSession?.current_fase?.startsWith('01/')) {
      faseKey = currentSession.current_fase;
    }
    if (!faseKey) return;
    try {
      const headingText = faseService.getCurrentHeading(JSON.stringify(motherfile), faseKey);
      const formatted = faseService.formatHeadingText(headingText || '');
      const hash = JSON.stringify(formatted || []);
      if (hash !== lastHeadingRef.current) {
        lastHeadingRef.current = hash;
        setCurrentHeading(formatted && formatted.length ? formatted : ['']);
        setCurrentHeadingKey(`${faseKey}:${hash}`);
      }
    } catch (e) {
      console.error('Failed to parse heading from motherfile', e);
    }
  }, [currentPhase, motherfile, currentSession?.current_fase]);

  // Helper to advance phases with fade-out/in of heading
  const advancePhase = (next: typeof currentPhase) => {
    setHeadingVisible(false);
    setTimeout(() => {
      setCurrentPhase(next);
      // Allow Typewriter to mount new text, then fade in
      requestAnimationFrame(() => {
        setHeadingVisible(true);
      });
    }, fadeDurationMs);
  };

  const handleTeamSubmit = () => {
    if (!teamNumber || !currentSession) return;

    setIsLoading(true);

    // Get team assignments from prefixed player names (rock-solid approach)
    const playerNames = teamService.parsePlayerNames(currentSession.playernames);
    const teamAssignments = teamService.generateTeamAssignments(playerNames, currentSession.nr_teams || 1);

    const selectedTeamMembers = teamAssignments[parseInt(teamNumber)] || [];

    setTeamMembers(selectedTeamMembers);

    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem(getPlayerStorageKey('rankingPlayerData')) || '{}');
        localStorage.setItem(getPlayerStorageKey('rankingPlayerData'), JSON.stringify({ ...saved, teamNumber }));
      } catch {}
    }

    setIsLoading(false);

    // If session is on 01/01, wait until quizmaster asks "Wat is jouw naam?" (01/02)
    // This stops rapid taps from accidentally double-clicking player names!
    if (currentSession.current_fase === '01/01') {
      advancePhase('team_wait');
    } else {
      advancePhase('name');
    }
  };

  // Poll compact phone session state (?view=phone&v=<etag>) with 304 Not Modified + visibility pause + standby backoff
  const pollPlayerSession = useCallback(async (signal: AbortSignal) => {
    if (!currentSession?.id) return;
    try {
      const sessionId = currentSession.id;
      const params = new URLSearchParams(window.location.search);
      const pollId = params.get('code') ? sessionId : 'latest';

      let savedPlayerId = '';
      try {
        savedPlayerId = JSON.parse(localStorage.getItem(getPlayerStorageKey('rankingPlayerData')) || '{}')?.playerId || '';
      } catch {}

      const q = new URLSearchParams({
        id: pollId,
        view: 'phone',
        c: clientIdRef.current,
      });
      const connType = (navigator as unknown as { connection?: { type?: string } }).connection?.type;
      if (connType === 'cellular') q.set('net', 'mobile');
      else if (connType === 'wifi' || connType === 'ethernet') q.set('net', 'wifi');
      if (savedPlayerId) q.set('pid', savedPlayerId);
      if (selectedPlayerName) q.set('pname', selectedPlayerName);
      if (lastEtagRef.current) q.set('v', lastEtagRef.current);
      // Only request full roster if we don't already have playernames cached locally
      if (currentSession.playernames && !currentSession.current_fase?.startsWith('01/')) {
        q.set('roster', '0');
      }

      const res = await fetch(`/api/session-state?${q.toString()}`, { signal, cache: 'no-store' });
      if (res.status === 304) {
        consecutivePollErrorsRef.current = 0;
        if (connectionStatus !== 'ok') setConnectionStatus('ok');
        return;
      }
      if (!res.ok) {
        consecutivePollErrorsRef.current += 1;
        if (consecutivePollErrorsRef.current >= 2) setConnectionStatus('offline');
        return;
      }

      const payload = await res.json();
      const fresh = payload?.session ? withPreviewFase(payload.session) : null;
      if (!fresh) return;

      consecutivePollErrorsRef.current = 0;
      setConnectionStatus(payload?.stale ? 'stale' : 'ok');
      if (payload?.etag) {
        lastEtagRef.current = payload.etag;
      }

      if (fresh.id !== currentSession.id) {
        lastEtagRef.current = '';
        setCurrentSession(fresh);
        return;
      }

      // Parse module states present in compact payload
      Object.values(FASES).forEach((mod) => {
        const sf = mod.stateField;
        if (!sf || fresh[sf] === undefined) return;
        const str = safeJsonStr(fresh[sf]);
        if (str) setModuleStates((prev) => (prev[sf] === str ? prev : { ...prev, [sf]: str }));
      });

      setCurrentSession((prev: RankingSession | null) => {
        if (!prev) return fresh;
        const mergedPlayernames = fresh.playernames !== undefined ? fresh.playernames : prev.playernames;
        const mergedJoined = fresh.joined_players !== undefined ? fresh.joined_players : prev.joined_players;
        const mergedLeaders = fresh.teamleaders !== undefined ? fresh.teamleaders : (prev as Record<string, unknown>).teamleaders;

        const prevJoined = JSON.stringify(prev.joined_players || []);
        const freshJoined = JSON.stringify(mergedJoined || []);
        const prevLeaders = JSON.stringify((prev as Record<string, unknown>).teamleaders || {});
        const freshLeaders = JSON.stringify(mergedLeaders || {});

        if (fresh.current_fase === '01/01' && prev.current_fase !== '01/01') {
          try {
            localStorage.removeItem(getPlayerStorageKey('rankingPlayerData'));
            localStorage.removeItem('krakende_pos_choice');
            localStorage.removeItem('krakende_neg_choice');
            localStorage.removeItem('me_player_data');
          } catch {}
          setTeamNumber('');
          setSelectedPlayerName('');
          setTeamMembers([]);
          setShowTeamInfo(false);
          setVotedTeamLeader(null);
          setLeaderVoteStatus('idle');
          setCurrentPhase('team');
        }

        if (
          prev.current_fase === fresh.current_fase &&
          prev.headings === fresh.headings &&
          prev.playernames === mergedPlayernames &&
          prevJoined === freshJoined &&
          prevLeaders === freshLeaders &&
          prev.photoAppDisabled === fresh.photoAppDisabled
        ) {
          return prev;
        }
        return {
          ...prev,
          ...fresh,
          playernames: mergedPlayernames,
          joined_players: mergedJoined,
          teamleaders: mergedLeaders,
        };
      });
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        consecutivePollErrorsRef.current += 1;
        if (consecutivePollErrorsRef.current >= 2) setConnectionStatus('offline');
      }
    }
  }, [currentSession?.id, currentSession?.playernames, currentSession?.current_fase, selectedPlayerName, connectionStatus]);

  const getPhonePollInterval = useCallback(() => {
    const fase = currentSession?.current_fase || '';
    const isStandbyOrTrailer =
      fase === '01/04' ||
      fase === '01/05' ||
      fase === '07/01' ||
      fase === '10/01' ||
      fase === '13/01' ||
      fase === '17/01';
    return isStandbyOrTrailer ? 3000 : 1200;
  }, [currentSession?.current_fase]);

  useSingleFlightPoll(pollPlayerSession, getPhonePollInterval, {
    enabled: !!currentSession?.id,
    jitterMs: 300,
    timeoutMs: 8000,
    pauseWhenHidden: true,
  });

  // Fade out and close the welcome popup (1s)
  const closeWelcomePopup = () => {
    setWelcomePopupFadingOut(true);
    setTimeout(() => {
      setShowWelcomePopup(false);
      setWelcomePopupFadingOut(false);
    }, 1000);
  };

  const handleManualReset = () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(getPlayerStorageKey('rankingPlayerData'));
        localStorage.removeItem(getPlayerStorageKey('rankingSessionId'));
        localStorage.removeItem('krakende_pos_choice');
        localStorage.removeItem('krakende_neg_choice');
        localStorage.removeItem('me_player_data');
      } catch (e) {
        console.warn('[Player] Error clearing localStorage:', e);
      }
      setTeamNumber('');
      setSelectedPlayerName('');
      setTeamMembers([]);
      setShowTeamInfo(false);
      setVotedTeamLeader(null);
      setCurrentPhase('team');
      window.location.reload();
    }
  };

  const submitTeamLeaderVote = async (leaderName: string) => {
    if (!currentSession || leaderVoteStatus === 'sending') return;
    const clean = (n: string) => (n || '').replace(/^\d+[\s_-]*/, '').trim().toLowerCase();
    if (selectedPlayerName && clean(leaderName) === clean(selectedPlayerName)) {
      console.warn('Cannot vote for yourself as team leader');
      return;
    }

    // Preview (/phone-stages): never write the live session
    if (getPreviewFase()) {
      setPendingLeaderName(leaderName);
      setLeaderVoteStatus('saved');
      return;
    }

    setPendingLeaderName(leaderName);
    setLeaderVoteError(null);
    setLeaderVoteStatus('sending');

    let savedPlayerId = '';
    if (typeof window !== 'undefined') {
      try {
        savedPlayerId = JSON.parse(localStorage.getItem(getPlayerStorageKey('rankingPlayerData')) || '{}')?.playerId || '';
      } catch {}
    }
    const idempotencyKey = `${currentSession.id}::01/07::${savedPlayerId || `${teamNumber}:${selectedPlayerName}`}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch('/api/session-state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          id: currentSession.id,
          action: 'vote_teamleader',
          playerId: savedPlayerId || undefined,
          playerName: selectedPlayerName,
          leaderName,
          teamNumber: Number(teamNumber),
          idempotencyKey,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success !== true) {
        setVotedTeamLeader(null);
        setLeaderVoteStatus('failed');
        setLeaderVoteError(data?.error || 'Stem kon niet worden opgeslagen.');
        return;
      }
      setVotedTeamLeader(leaderName);
      setLeaderVoteStatus('saved');
    } catch (e) {
      console.error('Failed to save team leader vote', e);
      setVotedTeamLeader(null);
      setLeaderVoteStatus('failed');
      setLeaderVoteError('Geen verbinding met de server. Tik op Opnieuw versturen.');
    } finally {
      clearTimeout(timer);
    }
  };

  // Restore server-confirmed team leader vote on reload
  useEffect(() => {
    if (!currentSession || !teamNumber || !selectedPlayerName) return;
    const rawLeaders = (currentSession as Record<string, unknown>).teamleaders;
    let parsedLeaders: Record<string, unknown> | null = null;
    if (typeof rawLeaders === 'string') {
      try { parsedLeaders = JSON.parse(rawLeaders); } catch { parsedLeaders = null; }
    } else if (rawLeaders && typeof rawLeaders === 'object') {
      parsedLeaders = rawLeaders as Record<string, unknown>;
    }
    const voters = parsedLeaders?._voters as Record<string, unknown> | undefined;
    const cleanVoter = selectedPlayerName.replace(/^\d+[\s_-]*/, '').trim();
    const voterKey = `${Number(teamNumber)}:${cleanVoter}`;
    const serverLeader = voters?.[voterKey];
    if (serverLeader && !votedTeamLeader) {
      setVotedTeamLeader(typeof serverLeader === 'string' ? serverLeader : 'Opgeslagen');
      setLeaderVoteStatus('saved');
    }
  }, [currentSession, teamNumber, selectedPlayerName, votedTeamLeader]);

  const handleDiySubmit = async (rawName: string, allowExisting = false) => {
    if (joinStatus === 'sending') return;
    const trimmed = rawName.trim();
    if (trimmed.length < 2) {
      setJoinStatus('failed');
      setPendingJoinName(trimmed);
      setJoinError('Vul minstens 2 letters in voor je naam.');
      return;
    }
    if (!currentSession?.id) {
      setJoinStatus('failed');
      setPendingJoinName(trimmed);
      setJoinError('Geen actieve show-sessie gevonden. Probeer opnieuw.');
      return;
    }

    // Preview (/phone-stages): never write the live session
    if (getPreviewFase()) {
      setSelectedPlayerName(trimmed);
      setJoinStatus('saved');
      return;
    }

    setJoinStatus('sending');
    setPendingJoinName(trimmed);
    setJoinError(null);
    setDiyDuplicate(null);

    const maxAttempts = 2;
    let lastError = 'Verbinding met show-server mislukt.';

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch('/api/session-state', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            id: currentSession.id,
            action: 'diy_join_player',
            playerName: trimmed,
            allowExisting,
          }),
        });
        clearTimeout(timeoutId);

        const json = await res.json().catch(() => ({}));
        if (res.status === 409 && json?.duplicate) {
          setDiyDuplicate({
            existingName: String(json.existingName || trimmed),
            existingTeam: Number(json.existingTeam) || 1,
          });
          setDiySuffix('');
          setJoinStatus('idle');
          setPendingJoinName(null);
          setJoinError(null);
          return;
        }

        if (res.ok && json?.success !== false && json?.playerName && json?.teamNumber) {
          const assignedTeam = String(json.teamNumber);
          const confirmedName = String(json.playerName);
          const savedStr = localStorage.getItem(getPlayerStorageKey('rankingPlayerData'));
          let existing = {};
          try { existing = JSON.parse(savedStr || '{}'); } catch {}
          const data = {
            ...existing,
            teamNumber: assignedTeam,
            playerName: confirmedName,
          };
          setPlayerData(data as any);
          localStorage.setItem(getPlayerStorageKey('rankingPlayerData'), JSON.stringify(data));
          setTeamNumber(assignedTeam);
          setSelectedPlayerName(confirmedName);
          setJoinStatus('saved');
          setPendingJoinName(null);
          setJoinError(null);
          setDiyDuplicate(null);
          setCurrentPhase('name');
          return;
        }

        lastError = json?.error || `Serverfout (${res.status})`;
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          break;
        }
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        lastError =
          (err as { name?: string })?.name === 'AbortError'
            ? 'Time-out (trage verbinding). Tik op opnieuw.'
            : 'Geen verbinding met de show-server.';
      }

      if (attempt + 1 < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
    }

    setJoinStatus('failed');
    setJoinError(lastError);
  };

  const handleNameSelection = async (name: string) => {
    if (joinStatus === 'sending') return;
    if (!currentSession?.id) {
      setJoinStatus('failed');
      setPendingJoinName(name);
      setJoinError('Geen actieve show-sessie gevonden. Probeer opnieuw.');
      return;
    }

    // Preview (/phone-stages): show the joined screen locally, never write the live session
    if (getPreviewFase()) {
      setSelectedPlayerName(name);
      setJoinStatus('saved');
      setPendingJoinName(null);
      setJoinError(null);
      return;
    }

    setJoinStatus('sending');
    setPendingJoinName(name);
    setJoinError(null);

    const maxAttempts = 2;
    let lastError = 'Verbinding met show-server mislukt.';

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch('/api/session-state', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            id: currentSession.id,
            action: 'join_player',
            playerName: name,
          }),
        });
        clearTimeout(timeoutId);

        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.success !== false) {
          // Only persist and confirm after server acknowledgement
          const savedStr = localStorage.getItem(getPlayerStorageKey('rankingPlayerData'));
          let existing = {};
          try { existing = JSON.parse(savedStr || '{}'); } catch { }
          const data = {
            ...existing,
            teamNumber,
            playerName: name,
          };
          setPlayerData(data as any);
          localStorage.setItem(getPlayerStorageKey('rankingPlayerData'), JSON.stringify(data));
          setSelectedPlayerName(name);
          setJoinStatus('saved');
          setPendingJoinName(null);
          setJoinError(null);
          return;
        }

        lastError = json?.error || `Serverfout (${res.status})`;
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          break;
        }
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        lastError =
          (err as { name?: string })?.name === 'AbortError'
            ? 'Time-out (trage verbinding). Tik op opnieuw.'
            : 'Geen verbinding met de show-server.';
      }

      if (attempt + 1 < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
    }

    setJoinStatus('failed');
    setJoinError(lastError);
  };

  // Reconcile joined_players after reconnect or page reload if this phone's name is missing on the server
  useEffect(() => {
    if (!currentSession?.id || !selectedPlayerName || getPreviewFase()) return;
    if (currentSession.current_fase === '01/01') return;
    const joinedList = Array.isArray(currentSession.joined_players) ? currentSession.joined_players : null;
    if (!joinedList || joinedList.includes(selectedPlayerName)) return;

    const now = Date.now();
    if (now - lastJoinReconcileRef.current < 6000) return;
    lastJoinReconcileRef.current = now;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    fetch('/api/session-state', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        id: currentSession.id,
        action: 'join_player',
        playerName: selectedPlayerName,
      }),
    })
      .catch(() => {})
      .finally(() => clearTimeout(timeoutId));
  }, [currentSession?.id, currentSession?.current_fase, currentSession?.joined_players, selectedPlayerName]);

  const phoneStateMarker = <span hidden data-ranking-phone={JSON.stringify({
    sessionId: currentSession?.id, fase: currentSession?.current_fase, phase: currentPhase,
    playerName: selectedPlayerName, team: teamNumber,
    turn: Object.entries(moduleStates).map(([key, raw]) => {
      try { const state = JSON.parse(raw); return [key, state.phase, state.currentQuestion?.phase, state.currentQuestion?.questionIndex]; }
      catch { return [key]; }
    }),
  })} />;

  const connectionBanner =
    connectionStatus !== 'ok' ? (
      <div
        role="status"
        className="fixed top-0 left-0 right-0 z-[10000] bg-[#ffc857] text-[#070f29] text-[15px] font-extrabold text-center py-1 px-3 shadow-md"
      >
        {connectionStatus === 'offline'
          ? '⚡ Verbinding met de show-server herstellen… even geduld'
          : '⚠️ Trage verbinding gedetecteerd — controleer of 4G/5G aan staat'}
      </div>
    ) : null;

  useEffect(() => {
    setPhoneIdentity({
      playerName: (selectedPlayerName || '').replace(/^\s*\d+[\s_-]*/, ''),
      gameTitle: String(currentSession?.showname || currentSession?.gamename || ''),
    });
  }, [selectedPlayerName, currentSession?.showname, currentSession?.gamename]);

  // Friendly 4G/5G Mobile Data Welcome Screen (shown once per session before joining/gameplay)
  if (currentSession && !isInitializing && !mobileDataAcked) {
    return (
      <div
        className="h-[100dvh] flex flex-col justify-between px-5 pb-5 text-white relative overflow-hidden"
        style={{
          fontFamily: '"Barlow Semi Condensed", "Barlow", sans-serif',
          background: PHONE_BG,
        }}
      >
        {phoneStateMarker}
        {connectionBanner}
        <div className="-mx-5">
          <PhoneHeader />
        </div>

        <div className="shrink-0 pt-8 max-w-sm mx-auto w-full flex flex-col items-center text-center gap-4">
          <div className={ph.label}>Welkom</div>
          <h1 className="text-[30px] font-normal tracking-wide text-white leading-tight [text-shadow:0_2px_10px_rgba(80,20,0,0.45)]">
            Super dat je meedoet!
          </h1>
          <p className="text-[20px] text-[#0a1638] font-medium leading-snug">
            We willen dat jouw telefoon vandaag zo soepel en snel mogelijk werkt. Zet daarom nu even je{' '}
            <strong className="text-white bg-[#0a1638] px-1.5 rounded">Wi-Fi uit</strong>.
          </p>
        </div>

        <div className="flex-1 w-full max-w-[280px] mx-auto flex items-center">
          <button
            type="button"
            data-jef-action="mobile-data-continue"
            onClick={handleConfirmMobileData}
            className={ph.primary}
          >
            Ja, ik heb wifi uitgezet
          </button>
        </div>
      </div>
    );
  }

  // Render module PlayerView if a registered fase module matches the current fase
  // Always render game modules (outside 01/) so players are never locked out
  if (currentSession?.current_fase && (!currentSession.current_fase.startsWith('01/') || currentPhase === 'complete')) {
    const mod = findFaseModule(currentSession.current_fase);
    if (mod?.PlayerView) {
      const allPlayerNames = teamService.parsePlayerNames(currentSession.playernames as string);
      const headingsJson = currentSession.headings as string || '{}';
      const heading = faseService.getCurrentHeading(headingsJson, currentSession.current_fase) || '';
      let imageName = faseService.getCurrentImage(headingsJson, currentSession.current_fase) || '';



      const showId = showIdFromHeadings(headingsJson);
      const mediaUrl = imageName ? motherfileService.fileUrl(imageName, showId) : '';

      let savedPlayerId: string | null = null;
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(getPlayerStorageKey('rankingPlayerData'));
          if (raw) savedPlayerId = JSON.parse(raw)?.playerId || null;
        } catch {
          savedPlayerId = null;
        }
      }

      return (
        <>{phoneStateMarker}
        {connectionBanner}
        <mod.PlayerView
          faseKey={currentSession.current_fase}
          sessionId={currentSession.id}
          moduleStateJson={mod.stateField ? moduleStates[mod.stateField] : undefined}
          onModuleStateJson={(json) => { if (mod.stateField) setModuleStates((prev) => ({ ...prev, [mod.stateField!]: json })); }}
          heading={heading}
          mediaUrl={mediaUrl}
          showId={showId}
          playerInfo={{
            playerId: savedPlayerId || selectedPlayerName || `anon_${teamNumber}`,
            playerName: selectedPlayerName || 'Speler',
            teamNumber: parseInt(teamNumber) || 0,
          }}
          allPlayerNames={allPlayerNames}
        />
        </>
      );
    }
  }

  if (sessionError) {
    return <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white p-6 text-center" role="alert">{sessionError}</div>;
  }

  // Prevent flash of onboarding screens if localStorage is still being checked
  if (isInitializing) {
    return (
      <div
        className="min-h-screen relative overflow-hidden flex items-center justify-center text-white text-[20px]"
        style={{
          fontFamily: 'Barlow Semi Condensed, sans-serif',
          background: PHONE_BG
        }}
      >
        <div className="animate-pulse text-[#ffc857] font-bold">Even geduld...</div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen relative overflow-hidden text-white"
      style={{
        fontFamily: '"Barlow Semi Condensed", "Barlow", sans-serif',
        background: PHONE_BG
      }}
    >
      {phoneStateMarker}
      {connectionBanner}
      <div
        onClick={() => {
          if (window.confirm('Reset iPhone local storage for this session?')) {
            handleManualReset();
          }
        }}
        className="fixed z-[9999] text-white/40 text-[15px] cursor-pointer select-none active:opacity-100 hover:text-white"
        style={{ fontFamily: 'monospace', bottom: '20px', left: '100px' }}
        title="Tap to reset player data"
      >
        {APP_VERSION} | {currentSession?.current_fase || ''}
      </div>
      {/* 12-Section Grid Container */}
      <div className="h-[100dvh] flex flex-col relative z-10">

        {/* Sections 1-3: Logo Background + Logo Overlay - Sticky Header */}
        <div
          className="shrink-0 relative sticky top-0 z-50 sticky-header flex flex-col justify-start"
        >
          <PhoneHeader />
        </div>

        {/* Sections 4-5: Dynamic Heading with Typewriter Animation */}
        <div className="shrink-0 flex flex-col items-center justify-start gap-4 px-5 pt-8 pb-4">
          {(() => {
            const f = currentSession?.current_fase || '';
            const steps: Record<string, string> = {
              '01/01': 'Intro · Team kiezen',
              '01/02': 'Intro · Aanmelden',
              '01/03': 'Intro · Aanmelden',
              '01/04': 'Intro · Teamnaam',
              '01/05': 'Intro · Teamyell',
              '01/06': 'Intro · Selfie video',
              '01/07': 'Intro · Teamleider',
            };
            return steps[f] ? <div className={ph.label}>{steps[f]}</div> : null;
          })()}
          <MemoTypewriterHeading
            lines={
              currentPhase === 'team'
                ? ['In welk team zit je?']
                : currentPhase === 'team_wait'
                ? [`Team ${teamNumber} gekozen!`, 'Wacht op quizmaster...']
                : currentPhase === 'name'
                ? (selectedPlayerName ? [`Welkom ${selectedPlayerName}!`, 'Je zit in:'] : ['Hoe heet je?'])
                : currentPhase === 'teamleader' || currentSession?.current_fase === '01/07'
                ? ['Wie is jullie', 'Teamleider?']
                : currentSession?.current_fase === '01/01'
                ? ['In welk team zit je?']
                : currentSession?.current_fase === '01/02' || currentSession?.current_fase === '01/03'
                ? (selectedPlayerName ? [`Welkom ${selectedPlayerName}!`, 'Je zit in:'] : ['Hoe heet je?'])
                : currentSession?.current_fase === '01/04'
                ? ['Wat wordt jullie', 'Teamnaam?']
                : currentSession?.current_fase === '01/05'
                ? ['Wat wordt jullie Teamyell?', 'Kort maar Krachtig']
                : currentSession?.current_fase === '01/06'
                ? ['Maak een selfie Video', 'en zet die in de Photo App']
                : (currentPhase === 'complete' && currentSession?.current_fase?.startsWith('01/'))
                ? ['Heel veel plezier vandaag', 'met de show!']
                : currentHeading
            }
            visible={headingVisible}
            animate={true}
          />
        </div>

        {/* Pub-style DIY Name Entry (when show has no Excel roster or DIY mode is enabled) */}
        {isDiyMode && !selectedPlayerName && (currentPhase === 'team' || currentPhase === 'name') && (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-2 gap-4 text-center">
            {diyDuplicate ? (
              <div className="bg-[#16296a] px-5 py-5 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-sm w-full flex flex-col gap-3">
                <div className="text-[20px] font-normal uppercase text-[#ffc857]">
                  &quot;{diyDuplicate.existingName}&quot; staat er al in!
                </div>
                <button
                  type="button"
                  onClick={() => void handleDiySubmit(diyDuplicate.existingName, true)}
                  className="w-full py-3 px-4 rounded-2xl bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-2 border-white text-white font-extrabold uppercase text-[20px] shadow-lg active:scale-95 transition-all"
                >
                  Ja, dat ben ik! (Team {diyDuplicate.existingTeam})
                </button>
                <div className="border-t border-white/25 pt-3 flex flex-col gap-2">
                  <div className="text-[15px] font-bold text-white/90">
                    Nee, ik ben een andere {diyDuplicate.existingName} — voeg je voorletter toe:
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[20px] font-extrabold text-[#ffc857] shrink-0">{diyDuplicate.existingName}</span>
                    <input
                      type="text"
                      value={diySuffix}
                      onChange={(e) => setDiySuffix(e.target.value.replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase())}
                      placeholder="B"
                      maxLength={2}
                      className="w-16 text-center text-[20px] font-black uppercase rounded-lg bg-[#fbf4dc] text-[#070f29] py-2 border-2 border-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={diySuffix.trim().length === 0}
                      onClick={() => void handleDiySubmit(`${diyDuplicate.existingName} ${diySuffix.trim()}`)}
                      className="flex-1 py-2.5 px-3 rounded-lg bg-[#0A1752] text-white font-extrabold text-[15px] border-2 border-white disabled:opacity-40 active:scale-95 transition-all"
                    >
                      Doe mee →
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDiyDuplicate(null)}
                  className="text-[15px] underline text-[#a99f86] hover:text-[#fbf4dc]"
                >
                  Andere naam invullen
                </button>
              </div>
            ) : joinStatus === 'sending' ? (
              <div className="bg-[#16296a] px-6 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full flex flex-col items-center gap-3">
                <div className="w-14 h-14 rounded-full border-4 border-white/30 border-t-white animate-spin" />
                <div className="text-[20px] font-normal uppercase">Aanmelden…</div>
                <div className="text-[30px] font-black text-[#ffc857] uppercase">{pendingJoinName}</div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleDiySubmit(diyNameInput);
                }}
                className="bg-[#16296a] px-5 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-sm w-full flex flex-col gap-3"
              >
                <label htmlFor="diy-player-name" className="text-[20px] font-normal uppercase tracking-wide">
                  Wat is je voornaam?
                </label>
                <input
                  id="diy-player-name"
                  type="text"
                  value={diyNameInput}
                  onChange={(e) => {
                    setDiyNameInput(e.target.value);
                    if (joinStatus === 'failed') {
                      setJoinStatus('idle');
                      setJoinError(null);
                    }
                  }}
                  placeholder="Typ je voornaam…"
                  autoComplete="given-name"
                  maxLength={24}
                  className="w-full px-4 py-3.5 rounded-xl bg-[#fbf4dc] text-[#070f29] text-[30px] font-bold text-center border-2 border-white shadow-inner outline-none focus:ring-4 focus:ring-[#ff2d86]/60"
                />
                {joinStatus === 'failed' && joinError && (
                  <div className="text-[15px] font-bold text-white bg-[#ff2d86]/30 rounded-lg py-1.5 px-2">
                    {joinError}
                  </div>
                )}
                <button
                  type="submit"
                  data-jef-action="diy-join-submit"
                  disabled={diyNameInput.trim().length < 2}
                  className="w-full py-3.5 px-6 rounded-2xl text-[30px] font-extrabold uppercase tracking-wide bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] text-white border-2 border-white shadow-xl active:scale-95 disabled:opacity-45 transition-all"
                  style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                >
                  Doe mee →
                </button>
                <p className="text-[15px] text-white/80">
                  Je wordt automatisch ingedeeld in een team.
                </p>
              </form>
            )}
          </div>
        )}

        {/* Sections 6-12: Team Selection Buttons & Actions (Roster / Excel mode) */}
        {!isDiyMode && currentPhase === 'team' && (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-2 gap-4">
            {(() => {
              const nrTeams = Math.max(1, currentSession?.nr_teams || 4);
              const teams = Array.from({ length: nrTeams }, (_, i) => i + 1);

              let gridCols = 'grid-cols-2 gap-4 max-w-[260px]';
              let badgeSize = 'w-24 h-24 text-5xl border-[6px]';
              if (nrTeams > 4 && nrTeams <= 6) {
                gridCols = 'grid-cols-3 gap-3 max-w-[300px]';
                badgeSize = 'w-20 h-20 text-4xl border-[5px]';
              } else if (nrTeams > 6 && nrTeams <= 8) {
                gridCols = 'grid-cols-4 gap-2.5 max-w-[320px]';
                badgeSize = 'w-16 h-16 text-3xl border-[4px]';
              } else if (nrTeams > 8) {
                gridCols = 'grid-cols-4 sm:grid-cols-5 gap-2 max-w-[340px]';
                badgeSize = 'w-14 h-14 text-2xl border-[3px]';
              }

              return (
                <>
                  <div className={`grid ${gridCols} w-full place-items-center`}>
                    {teams.map((t) => {
                      const isSelected = teamNumber === String(t);
                      return (
                        <button
                          key={t}
                          data-jef-team={t}
                          onClick={() => setTeamNumber(String(t))}
                          className={`rounded-full flex items-center justify-center font-bold transition-all active:scale-95 shadow-xl ${
                            isSelected
                              ? 'bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-white text-white scale-105 shadow-[0_0_22px_rgba(255,45,134,0.55)]'
                              : 'bg-[#16296a] border-white/30 text-[#ffc857]'
                          } ${badgeSize}`}
                          style={{ fontFamily: PHONE_FONT }}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>

                  {/* Confirm & Go Back / Change controls */}
                  <div className="w-full max-w-xs flex flex-col items-center gap-2 mt-2 min-h-[85px] justify-center">
                    {teamNumber ? (
                      <>
                        <button
                          onClick={handleTeamSubmit}
                          data-jef-action="team-confirm"
                          disabled={isLoading}
                          className="w-full py-3 px-6 rounded-2xl text-[30px] font-bold uppercase tracking-wide bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] text-white border-2 border-white shadow-xl active:scale-95 transition-all animate-scale-in flex items-center justify-center"
                          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                        >
                          Bevestig Team {teamNumber}
                        </button>
                        <button
                          onClick={() => setTeamNumber('')}
                          className="text-[#0a1638]/80 hover:text-[#0a1638] underline text-[15px] font-semibold tracking-wide active:opacity-75 transition-all"
                          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                        >
                          Kies een ander team
                        </button>
                      </>
                    ) : (
                      <p
                        className="text-[#0a1638]/75 text-[15px] font-semibold tracking-wide text-center"
                        style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                      >
                        Tik op jouw teamnummer
                      </p>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* Waiting for Quizmaster to advance to "Wat is jouw naam?" (Fase 01/02) */}
        {currentPhase === 'team_wait' && (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-2 gap-4 text-center">
            <div className="bg-[#16296a] px-6 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full animate-fade-in flex flex-col items-center">
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center mb-3 bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-4 border-white shadow-[0_0_22px_rgba(255,45,134,0.5)]"
              >
                <span className="text-5xl font-bold text-white" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                  {teamNumber}
                </span>
              </div>
              <div className="text-[30px] font-normal text-white mb-2" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                Team {teamNumber} bevestigd!
              </div>
              <p className="text-white/90 text-[15px] font-medium mb-5 leading-relaxed" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                Wacht tot de quizmaster vraagt:<br />
                <span className="text-[#ffc857] font-bold text-[20px]">&quot;Wat is jouw naam?&quot;</span>
              </p>
              <button
                onClick={() => {
                  setTeamNumber('');
                  setTeamMembers([]);
                  advancePhase('team');
                }}
                className="text-[#a99f86] hover:text-[#fbf4dc] underline text-[15px] font-semibold active:opacity-75 transition-all"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              >
                ← Kies een ander team
              </button>
            </div>
          </div>
        )}

        {/* Intro steps (Teamnaam, Teamyell, Selfie) */}
        {currentPhase === 'intro_step' && (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 text-center">
            <div className="bg-[#16296a] px-6 py-5 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full animate-fade-in flex flex-col items-center">
              <div className="text-[30px] font-normal tracking-wide">
                {teamNumber ? `Team ${teamNumber}` : 'Jouw Team'}
              </div>
              {selectedPlayerName && (
                <div className="text-[20px] font-semibold opacity-95 mt-1">{selectedPlayerName}</div>
              )}
              {currentSession?.current_fase === '01/06' ? (
                <div className="w-full flex flex-col items-center mt-3 pt-3 border-t border-white/20 gap-3">
                  {(() => {
                    const isPhotoDisabled = Boolean(
                      currentSession?.photoAppDisabled ||
                        (() => {
                          try {
                            return JSON.parse(String(currentSession?.headings || '{}'))?._disablePhotoApp;
                          } catch {
                            return false;
                          }
                        })()
                    );
                    if (isPhotoDisabled) {
                      return (
                        <div className="text-[15px] text-white/90 font-medium">
                          Maak samen een leuke groepsselfie met je eigen camera!
                        </div>
                      );
                    }
                    const cleanTeam = teamNumber && teamNumber !== '0' ? teamNumber : '';
                    const returnToPlayer =
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/player?code=${encodeURIComponent(currentSession?.id || '')}`
                        : `/player?code=${encodeURIComponent(currentSession?.id || '')}`;
                    const photoAppHref = buildUniversalPhotoAppUrl({
                      sessionId: currentSession?.id || '',
                      photocircle: currentSession?.photocircle,
                      showName: String(currentSession?.showname || currentSession?.gamename || 'Ranking Show'),
                      playerName: selectedPlayerName,
                      teamNumber: cleanTeam,
                      returnUrl: returnToPlayer,
                      returnLabel: 'Terug naar Ranking',
                    });
                    return (
                      <div className="w-full flex flex-col items-center gap-2">
                        <a
                          href={photoAppHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-3.5 px-4 rounded-2xl bg-[#16296a] text-[#fbf4dc] font-bold uppercase tracking-wide border border-white/40 flex items-center justify-center gap-2 active:scale-95 transition-all text-[20px]"
                          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                        >
                          <span>Photo App{cleanTeam ? ` [ Team ${cleanTeam} ]` : ''}</span>
                          <svg className="w-5 h-5 text-white/80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                          </svg>
                        </a>
                        <div className="mt-1 text-white/95 text-[15px] font-bold leading-snug drop-shadow" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                          Vergeet niet om filmpjes en foto&apos;s te delen.
                        </div>
                        <div className="text-[#ffc857] text-[15px] font-bold drop-shadow tracking-wide" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                          [ vooral van de quizmaster want die tellen dubbel ]
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="text-[15px] opacity-80 mt-3 font-normal border-t border-white/20 pt-2">
                  Overleg nu met je teamgenoten!
                </div>
              )}
              <button
                onClick={() => {
                  setTeamNumber('');
                  setSelectedPlayerName('');
                  setTeamMembers([]);
                  setShowTeamInfo(false);
                  advancePhase('team');
                }}
                className="mt-3 text-[#a99f86] hover:text-[#fbf4dc] underline text-[15px] font-semibold active:opacity-75 transition-all"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              >
                ← Kies een ander team / naam
              </button>
            </div>
          </div>
        )}

        {/* Sections 6-12: Team Members Display (Name & Teamleader selection) */}
        <div className="flex-1 min-h-0 empty:hidden overflow-hidden w-full flex flex-col px-5 pt-1 pb-5">
          {(currentPhase === 'name' || currentPhase === 'teamleader' || currentSession?.current_fase === '01/07') && (!teamNumber || teamMembers.length === 0) && (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-white text-center">
              <p className="text-[20px] font-bold" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                Geen team geselecteerd
              </p>
              <button
                onClick={() => {
                  setTeamNumber('');
                  setTeamMembers([]);
                  advancePhase('team');
                }}
                className="px-6 py-2.5 rounded-full bg-[#0A1752] text-white text-[20px] font-bold border-2 border-white shadow-md active:scale-95"
                style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
              >
                Kies je team
              </button>
            </div>
          )}
          {/* Sending / Failed Player Join View (Roster mode — never confirm before server acknowledgement) */}
          {!isDiyMode && currentPhase === 'name' && !selectedPlayerName && (joinStatus === 'sending' || joinStatus === 'failed') && (
            <div className="w-full h-full flex flex-col items-center justify-center px-4 text-center">
              <div className="bg-[#16296a] px-6 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full flex flex-col items-center gap-3">
                {joinStatus === 'sending' ? (
                  <>
                    <div className="w-14 h-14 rounded-full border-4 border-white/30 border-t-white animate-spin" />
                    <div className="text-[20px] font-normal uppercase">Aanmelden…</div>
                    <div className="text-[30px] font-black text-[#ffc857] uppercase">{pendingJoinName}</div>
                  </>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-full bg-[#ff2d86] border-2 border-white flex items-center justify-center text-[30px] font-bold">
                      !
                    </div>
                    <div className="text-[20px] font-normal uppercase">Aanmelden niet gelukt</div>
                    <div className="text-[#ffc857] font-bold text-[20px]">{pendingJoinName}</div>
                    <div className="text-[15px] text-[#ff2d86]">{joinError}</div>
                    {pendingJoinName && (
                      <button
                        type="button"
                        data-jef-action="join-retry"
                        onClick={() => void handleNameSelection(pendingJoinName)}
                        className="w-full py-3 px-4 rounded-2xl bg-gradient-to-b from-[#ffe08a] to-[#f2b84b] border-2 border-white text-[#070f29] font-extrabold text-[20px] uppercase tracking-wide shadow-lg active:scale-95 transition-all"
                      >
                        ↻ Opnieuw aanmelden
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setJoinStatus('idle');
                        setJoinError(null);
                        setPendingJoinName(null);
                      }}
                      className="text-[15px] underline text-[#a99f86] hover:text-[#fbf4dc]"
                    >
                      Andere naam kiezen
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Confirmed Player View: Once a player assigns their name, that phone is assigned to that player. Rest of the names are not there anymore! */}
          {currentPhase === 'name' && selectedPlayerName && (
            <div className="w-full h-full flex flex-col items-center justify-center px-4 text-center">
              <div className="bg-[#16296a] px-6 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full animate-fade-in flex flex-col items-center">
                <div className="w-24 h-24 rounded-full flex items-center justify-center mb-4 bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-4 border-white shadow-[0_0_22px_rgba(255,45,134,0.5)]">
                  <span className="text-5xl font-bold text-white" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                    {teamNumber}
                  </span>
                </div>
                <div className="text-[15px] uppercase tracking-wider opacity-80 font-bold">Team {teamNumber}</div>
                <div className="text-[30px] font-normal tracking-wide mt-1 text-[#ffc857] uppercase" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                  {selectedPlayerName}
                </div>
                <div className="text-[20px] opacity-95 mt-4 font-bold border-t border-white/20 pt-3 flex items-center justify-center">
                  <span>Je bent ingelogd!</span>
                </div>
              </div>
            </div>
          )}

          {/* Sending / Failed Team Leader Vote View (never mark saved before server acknowledgement) */}
          {(currentPhase === 'teamleader' || currentSession?.current_fase === '01/07') && !votedTeamLeader && (leaderVoteStatus === 'sending' || leaderVoteStatus === 'failed') && (
            <div className="w-full h-full flex flex-col items-center justify-center px-4 text-center">
              <div className="bg-[#16296a] px-6 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full flex flex-col items-center gap-3">
                {leaderVoteStatus === 'sending' ? (
                  <>
                    <div className="w-14 h-14 rounded-full border-4 border-white/30 border-t-white animate-spin" />
                    <div className="text-[20px] font-normal uppercase">Stem versturen…</div>
                    <div className="text-[30px] font-black text-[#ffc857] uppercase">{pendingLeaderName}</div>
                  </>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-full bg-[#ff2d86] border-2 border-white flex items-center justify-center text-[30px] font-bold">
                      !
                    </div>
                    <div className="text-[20px] font-normal uppercase">Stem nog niet opgeslagen</div>
                    <div className="text-[#ffc857] font-bold text-[20px]">{pendingLeaderName}</div>
                    <div className="text-[15px] text-[#ff2d86]">{leaderVoteError}</div>
                    {pendingLeaderName && (
                      <button
                        type="button"
                        data-jef-action="vote-retry"
                        onClick={() => void submitTeamLeaderVote(pendingLeaderName)}
                        className="w-full py-3 px-4 rounded-2xl bg-gradient-to-b from-[#ffe08a] to-[#f2b84b] border-2 border-white text-[#070f29] font-extrabold text-[20px] uppercase tracking-wide shadow-lg active:scale-95 transition-all"
                      >
                        ↻ Opnieuw versturen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLeaderVoteStatus('idle');
                        setLeaderVoteError(null);
                        setPendingLeaderName(null);
                      }}
                      className="text-[15px] underline text-[#a99f86] hover:text-[#fbf4dc]"
                    >
                      Andere teamleider kiezen
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Confirmed Team Leader Vote View */}
          {(currentPhase === 'teamleader' || currentSession?.current_fase === '01/07') && votedTeamLeader && (
            <div className="w-full h-full flex flex-col items-center justify-center px-4 text-center">
              <div className="bg-[#16296a] px-6 py-6 rounded-3xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] text-[#fbf4dc] max-w-xs w-full animate-fade-in flex flex-col items-center">
                <div className="w-16 h-16 rounded-full border-2 border-[#36e4e8] text-[#36e4e8] flex items-center justify-center mb-3">
                  <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div className="text-[15px] uppercase tracking-wider opacity-80 font-bold">Je hebt gestemd op:</div>
                <div className="text-[30px] font-normal tracking-wide mt-1 text-[#ffc857] uppercase" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                  {votedTeamLeader}
                </div>
                <div className="text-[20px] opacity-95 mt-4 font-bold border-t border-white/20 pt-3">
                  Teamleider Team {teamNumber}
                </div>
              </div>
            </div>
          )}

          {/* Grid of names: shown during 'name' phase (Roster mode only, if player hasn't chosen yet) OR during 'teamleader' phase (if not voted yet) */}
          {((!isDiyMode && currentPhase === 'name' && !selectedPlayerName && joinStatus === 'idle') || ((currentPhase === 'teamleader' || currentSession?.current_fase === '01/07') && !votedTeamLeader && leaderVoteStatus === 'idle')) && teamNumber && teamMembers.length > 0 && (
            <div className="w-full h-full flex flex-col overflow-y-auto">
              {(() => {
                const isLeaderPhase = currentPhase === 'teamleader' || currentSession?.current_fase === '01/07';
                // Names already claimed by another phone (from session.joined_players)
                const joinedSet = new Set<string>(
                  Array.isArray(currentSession?.joined_players)
                    ? currentSession.joined_players
                    : (typeof currentSession?.joined_players === 'object' && currentSession?.joined_players !== null
                        ? Object.keys(currentSession.joined_players)
                        : [])
                );

                const cleanName = (n: string) => (n || '').replace(/^\d+[\s_-]*/, '').trim().toLowerCase();
                const myCleanName = cleanName(selectedPlayerName || (() => {
                  try {
                    const s = localStorage.getItem(getPlayerStorageKey('rankingPlayerData'));
                    return s ? JSON.parse(s).playerName : '';
                  } catch { return ''; }
                })());

                // Available members for this screen:
                // - In 'name' phase: exclude names already claimed by another phone (1 phone per player)
                // - In 'teamleader' phase: strictly exclude self (cannot vote for yourself)
                const availableMembers = isLeaderPhase
                  ? teamMembers.filter(m => cleanName(m) !== myCleanName)
                  : teamMembers.filter(m => !joinedSet.has(m) || cleanName(m) === myCleanName);

                const rowCount = Math.max(Math.ceil(availableMembers.length / 2), 1);

                if (availableMembers.length === 0) {
                  return (
                    <div className="flex flex-col items-center justify-center h-full text-white text-center px-4">
                      <p className="text-[20px] font-bold">
                        {isLeaderPhase ? 'Geen andere teamleden gevonden' : `Alle spelers in Team ${teamNumber} zijn al ingelogd!`}
                      </p>
                      {!isLeaderPhase && (
                        <button
                          onClick={() => {
                            setTeamNumber('');
                            setTeamMembers([]);
                            advancePhase('team');
                          }}
                          className="mt-4 text-[#0a1638]/80 hover:text-[#0a1638] text-[15px] underline font-medium active:opacity-75 transition-all"
                          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                        >
                          ← Kies een ander team
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div className="flex flex-col w-full gap-3 pb-2">
                    <div
                      className="grid grid-cols-2 gap-3 max-w-sm mx-auto w-full"
                      style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 60px))` }}
                    >
                      {availableMembers.map((member, index) => {
                        return (
                          <button
                            key={`${member}-${isLeaderPhase ? 'leader' : 'name'}`}
                            data-jef-name={!isLeaderPhase ? member : undefined}
                            data-jef-leader={isLeaderPhase ? member : undefined}
                            onClick={() => isLeaderPhase ? submitTeamLeaderVote(member) : handleNameSelection(member)}
                            className="w-full h-full rounded-2xl border-2 border-white shadow-[0_8px_18px_rgba(90,30,0,0.5)] bg-[#16296a] text-[#fbf4dc] text-center font-semibold overflow-hidden animate-fade-in active:scale-95 active:bg-[#ff2d86] transition-all flex items-center justify-center uppercase tracking-wide leading-tight"
                            style={{
                              fontFamily: 'Barlow Semi Condensed, sans-serif',
                              fontSize: '20px',
                              animationDelay: `${index * 80}ms`,
                              animationFillMode: 'both',
                              padding: '4px'
                            }}
                          >
                            <span className="truncate w-full px-1">{member}</span>
                          </button>
                        );
                      })}
                    </div>
                    {!isLeaderPhase && currentPhase === 'name' && (
                      <div className="flex justify-center pt-2">
                        <button
                          onClick={() => {
                            setTeamNumber('');
                            setTeamMembers([]);
                            advancePhase('team');
                          }}
                          className="text-[#0a1638]/80 hover:text-[#0a1638] text-[15px] underline font-medium active:opacity-75 transition-all"
                          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                        >
                          ← Kies een ander team (nu in Team {teamNumber})
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Welcome Popup - Shows after name selection */}
      {showWelcomePopup && (
        <div className={`fixed inset-0 bg-black/50 flex items-center justify-center z-50 transition-opacity duration-1000 ${welcomePopupFadingOut ? 'opacity-0' : 'opacity-100'}`}>
          <div className="flex items-center justify-center px-4">
            <div
              className="p-8 rounded-2xl shadow-2xl max-w-md w-full relative animate-scale-in"
              style={{
                background: PHONE_BG,
                border: '2px solid rgba(255,255,255,0.6)',
                minHeight: '320px'
              }}
            >
              {/* Close X button - Twice as big */}
              <button
                onClick={closeWelcomePopup}
                className="absolute top-4 right-4 w-20 h-20 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center text-white transition-colors z-10 leading-none"
                style={{ fontSize: '3.75rem', fontWeight: 300, lineHeight: 1 }}
              >
                ×
              </button>

              <div className="text-center text-white space-y-6 pt-16 px-2">
                <div className={ph.label}>Ingelogd</div>
                <h3 className="text-[30px] font-normal text-[#fbf4dc]" style={{ fontFamily: PHONE_FONT }}>
                  Welkom {selectedPlayerName}!
                </h3>

                <div className="text-[20px] leading-relaxed" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
                  <p>Je bent nu ingelogd in team {teamNumber}.</p>
                  <p></p>
                  <p>Heel veel plezier vandaag met de show!</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom CSS for animations */}
      <style jsx>{`
        @keyframes fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        
        @keyframes scale-in {
          from { 
            opacity: 0; 
            transform: scale(0.8); 
          }
          to { 
            opacity: 1; 
            transform: scale(1); 
          }
        }
        
        .animate-fade-in {
          animation: fade-in 0.5s ease-out;
        }
        
        .animate-scale-in {
          animation: scale-in 1.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        
        /* Remove number input spinners */
        .no-spinner::-webkit-outer-spin-button,
        .no-spinner::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        
        .no-spinner[type=number] {
          -moz-appearance: textfield;
        }
      `}</style>

      {/* Global styles to handle keyboard-open sticky behavior */}
      <style jsx global>{`
        body.keyboard-open .sticky-header { position: fixed !important; top: 0; left: 0; right: 0; }
      `}</style>
    </div>
  );
}
