"use client";
import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import type { FaseCommonProps } from '@/types/fases';
import TrailerTitleCard from '@/components/common/TrailerTitleCard';
import { ShowLogo } from '@/show/branding';
import { getMotionTitle } from '../../../../../rankingengine/packs';
import { planMotionTitle, splitHeading } from '@/components/motion/plan';

// Exact video durations on Display (in ms) so phone does not reveal stelling until video completes
const ZITTEN_DURATIONS: Record<string, number> = {
  '07/01': 22000, // TrailerZitten.mp4 (21.6s)
  '07/05': 14200, // RankingSuperfoods.m4v (14.2s)
  '07/06': 14500, // RankingFlirt.m4v (14.3s)
  '07/07': 14500, // RankingHouseparty.m4v (14.3s)
  '07/08': 15500, // RankingSocials.m4v (15.3s)
  '07/09': 15500, // RankingKleding.m4v (15.3s)
  '07/10': 17000, // All-In.m4v (16.8s)
  '07/11': 15500, // RankingSauna.m4v (15.3s)
  '07/12': 15500, // RankingCollega.m4v (15.3s)
  '07/13': 15500, // RankingBillen.m4v (15.3s)
  '07/14': 15500, // RankingGat.m4v (15.3s)
  '07/15': 15500, // RankingDrink.m4v (15.3s)
};

// All stellingen strictly split into two lines using /n
const ZITTEN_STELLINGEN: Record<string, string> = {
  '07/01': 'Zitten & Staan',
  '07/05': 'Superfoods /n Ik zweer erbij',
  '07/06': 'Ik flirt soms /n om iets te krijgen',
  '07/07': 'Houseparty /n Niks leukers dan',
  '07/08': 'Socials checken /n Het eerste wat ik doe',
  '07/09': 'Kleding /n Mijn hele salaris gaat op aan',
  '07/10': "In een 'all-in' /n Ik zweer bij een vakantie",
  '07/11': 'Sauna /n Ik vind dat zo vies',
  '07/12': 'Met een collega /n Heb ik weleens wat gehad',
  '07/13': 'Billen /n Ik val echt op',
  '07/14': 'Gat in mijn hand /n Ik heb een enorm',
  '07/15': 'Teveel /n Ik drink nooit',
};

const PlayerView: React.FC<FaseCommonProps> = ({ faseKey, sessionId, playerInfo, heading, showId }) => {
  const [choice, setChoice] = useState<'red' | 'blue' | null>(null);
  const [voteStatus, setVoteStatus] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');
  const [voteError, setVoteError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const prevFaseRef = useRef(faseKey);

  const handleVote = async (selected: 'red' | 'blue') => {
    if (!sessionId || !faseKey || voteStatus === 'sending') return;
    setChoice(selected);
    setVoteError(null);
    setVoteStatus('sending');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const pid =
        playerInfo?.playerId ||
        (typeof window !== 'undefined' ? localStorage.getItem('rankingPlayerData_slot1') || 'anon' : 'anon');
      const idempotencyKey = `${sessionId}::${faseKey}::${pid}`;
      const res = await fetch('/api/zitten-vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sessionId,
          fase: faseKey,
          playerId: pid,
          playerName: playerInfo?.playerName || 'Speler',
          teamNumber: playerInfo?.teamNumber || 0,
          choice: selected,
          idempotencyKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success !== true) {
        setVoteStatus('failed');
        setVoteError(data?.error || 'Stem kon niet worden opgeslagen.');
        return;
      }
      setVoteStatus('saved');
    } catch (e) {
      console.warn('[Zitten PlayerView] Vote failed:', e);
      setVoteStatus('failed');
      setVoteError('Geen verbinding met de server.');
    } finally {
      clearTimeout(timer);
    }
  };

  // Determine two-line stelling text
  const rawText = heading || (faseKey && ZITTEN_STELLINGEN[faseKey]) || 'Zitten en Staan';
  const lines = rawText.split(/\/[nN]/);
  const motion = getMotionTitle(showId, faseKey);
  const revealDelay = motion
    ? Math.ceil(planMotionTitle(splitHeading(rawText).title, motion.look).duration * 1000)
    : (faseKey && ZITTEN_DURATIONS[faseKey]) || 15500;

  // Use the same animation duration as the presenter/display, with legacy video fallback.
  useEffect(() => {
    if (faseKey !== prevFaseRef.current) {
      setChoice(null);
      setVoteStatus('idle');
      setVoteError(null);
      setIsReady(false);
      prevFaseRef.current = faseKey;
    }

    setIsReady(false);
    const timer = setTimeout(() => {
      setIsReady(true);
    }, revealDelay);

    return () => {
      clearTimeout(timer);
    };
  }, [faseKey, sessionId, showId, revealDelay]);

  // Inject keyframe animations once
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const id = 'zs-keyframes';
    if (document.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      @keyframes zsPopIn {
        0%   { transform: scale(0); opacity: 0; }
        60%  { transform: scale(1.15); opacity: 1; }
        100% { transform: scale(1); opacity: 1; }
      }
      @keyframes zsFadeUp {
        0%   { opacity: 0; transform: translateY(30px); }
        100% { opacity: 1; transform: translateY(0); }
      }
      @keyframes zsPulse {
        0%, 100% { opacity: 0.4; }
        50%      { opacity: 0.8; }
      }
    `;
    document.head.appendChild(style);
  }, []);

  // Trailer phase: show trailer title card on phone
  if (faseKey === '07/01') {
    return <TrailerTitleCard title="Zitten & Staan" fase="07/01" />;
  }

  // ── Full-screen colour after pressing (truthful sending / saved / failed states) ──
  if (choice && voteStatus !== 'idle') {
    const bg = choice === 'red'
      ? 'linear-gradient(135deg, #e53e3e 0%, #c53030 50%, #9b2c2c 100%)'
      : 'linear-gradient(135deg, #3182ce 0%, #2b6cb0 50%, #2c5282 100%)';

    return (
      <div
        className="fixed inset-0 z-[9999] flex flex-col items-center justify-center p-6"
        style={{ background: bg, fontFamily: 'Barlow Semi Condensed, sans-serif' }}
      >
        <div className="text-center flex flex-col items-center max-w-xs w-full" style={{ animation: 'zsPopIn 0.4s cubic-bezier(0.34,1.56,0.64,1)' }}>
          {voteStatus === 'sending' ? (
            <>
              <div className="w-16 h-16 rounded-full border-4 border-white/30 border-t-white animate-spin mb-4" />
              <div className="text-white text-2xl font-bold uppercase tracking-wider mb-1">
                {choice === 'red' ? 'Oneens versturen…' : 'Eens versturen…'}
              </div>
              <div className="text-white/80 text-sm">Even geduld…</div>
            </>
          ) : voteStatus === 'failed' ? (
            <>
              <div className="text-white text-5xl font-bold mb-2">⚠️</div>
              <div className="text-white text-2xl font-bold uppercase tracking-wider mb-1">
                Nog niet opgeslagen
              </div>
              <div className="text-white/90 text-sm mb-4">
                {voteError || 'Verbinding mislukt.'} Jouw keuze: <strong>{choice === 'red' ? 'Oneens' : 'Eens'}</strong>
              </div>
              <button
                type="button"
                data-jef-action="vote-retry"
                onClick={() => void handleVote(choice)}
                className="w-full py-3.5 px-5 rounded-2xl bg-white text-gray-900 font-extrabold text-lg uppercase tracking-wide shadow-xl active:scale-95 transition-all"
              >
                ↻ Opnieuw versturen
              </button>
              <button
                type="button"
                onClick={() => {
                  setVoteStatus('idle');
                  setVoteError(null);
                  setChoice(null);
                }}
                className="mt-3 text-white/85 underline text-sm"
              >
                Andere keuze maken
              </button>
            </>
          ) : (
            <>
              <div className="text-white text-6xl font-bold mb-2" style={{ textShadow: '0 4px 20px rgba(0,0,0,0.3)' }}>
                {choice === 'red' ? '🔴' : '🔵'}
              </div>
              <div className="text-white text-2xl font-bold uppercase tracking-wider mb-1">
                {choice === 'red' ? 'Je bent Oneens' : 'Je bent Eens'}
              </div>
              <div className="text-white/80 text-sm">Stem geregistreerd!</div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ── Normal view: gradient background + heading + red/blue buttons (no video) ──
  return (
    <div
      className="min-h-screen relative overflow-hidden flex flex-col"
      style={{
        fontFamily: 'Barlow Semi Condensed, sans-serif',
        background: 'linear-gradient(135deg, #e66f55 0%, #e4a86f 25%, #6d8fd0 50%, #6f6fbe 75%, #7fd2cc 100%)',
      }}
    >
      {/* Logo band */}
      <div
        className="relative bg-cover bg-center bg-no-repeat shrink-0 py-3 flex items-center justify-center"
        style={{
          backgroundImage: 'url(/assets/band.webp)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          minHeight: '105px',
        }}
      >
        <ShowLogo />
      </div>

      {/* Heading - strictly two lines, revealed only after display video is finished */}
      <div
        className="text-center px-6 pt-6 pb-2 transition-opacity duration-700 min-h-[90px] flex items-center justify-center"
        style={{ opacity: isReady ? 1 : 0 }}
      >
        <h1
          className="text-white text-2xl min-[380px]:text-3xl font-light leading-snug"
          style={{ fontFamily: 'Barlow Semi Condensed, sans-serif', textShadow: '0 2px 12px rgba(0,0,0,0.6)' }}
        >
          {lines.map((line, idx) => (
            <span key={idx} className="block w-full">
              {line.trim()}
            </span>
          ))}
        </h1>
      </div>

      {/* Red / Blue buttons - revealed only after display video is finished */}
      <div className="flex-1 flex items-center justify-center px-6">
        {isReady ? (
          <div className="flex flex-col items-center gap-4 w-full max-w-md" style={{ animation: 'zsFadeUp 0.5s ease-out both' }}>
            <div className="flex gap-6 w-full">
              <div className="flex-1 flex flex-col items-center gap-3">
                <button
                  onClick={() => handleVote('red')}
                  data-jef-vote="red"
                  className="w-full aspect-square rounded-3xl flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
                  style={{
                    background: 'linear-gradient(145deg, #e53e3e, #c53030)',
                    border: '4px solid rgba(255,255,255,0.3)',
                  }}
                >
                  <span className="text-white text-5xl font-extrabold" style={{ textShadow: '0 3px 12px rgba(0,0,0,0.4)' }}>
                    🔴
                  </span>
                </button>
                <div
                  className="text-white font-bold text-2xl tracking-wide "
                  style={{ textShadow: '0 2px 8px rgba(0,0,0,0.5)', fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                >
                  Oneens
                </div>
              </div>

              <div className="flex-1 flex flex-col items-center gap-3">
                <button
                  onClick={() => handleVote('blue')}
                  data-jef-vote="blue"
                  className="w-full aspect-square rounded-3xl flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
                  style={{
                    background: 'linear-gradient(145deg, #3182ce, #2b6cb0)',
                    border: '4px solid rgba(255,255,255,0.3)',
                  }}
                >
                  <span className="text-white text-5xl font-extrabold" style={{ textShadow: '0 3px 12px rgba(0,0,0,0.4)' }}>
                    🔵
                  </span>
                </button>
                <div
                  className="text-white font-bold text-2xl tracking-wide "
                  style={{ textShadow: '0 2px 8px rgba(0,0,0,0.5)', fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                >
                  Eens
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-white/60 text-xl text-center" style={{ animation: 'zsPulse 1.5s ease-in-out infinite' }}>
            Kijk naar het scherm…
          </div>
        )}
      </div>
    </div>
  );
};

export default PlayerView;
