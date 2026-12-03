"use client";
import React, { useState, useEffect, useRef } from 'react';
import type { FaseCommonProps } from '@/types/fases';
import TrailerTitleCard from '@/components/common/TrailerTitleCard';
import { PhoneShell, PhoneWait, ph } from '@/components/phone/phoneTheme';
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

  const LABEL = 'Ronde 1 · Zitten en Staan';
  const RED = 'linear-gradient(160deg, #ff5a5a, #c42b3a)';
  const BLUE = 'linear-gradient(160deg, #4a8dff, #2346b8)';
  const choiceLabel = choice === 'red' ? 'Oneens' : 'Eens';

  // ── After pressing: truthful sending / saved / failed states ──
  if (choice && voteStatus !== 'idle') {
    return (
      <PhoneShell label={LABEL}>
        <div className={`w-full p-6 flex flex-col items-center gap-3 ${ph.card}`} style={{ animation: 'zsPopIn 0.4s cubic-bezier(0.34,1.56,0.64,1)' }}>
          <div
            className="w-24 h-24 rounded-full border-4 border-white grid place-items-center text-white text-[20px] font-extrabold uppercase"
            style={{ background: choice === 'red' ? RED : BLUE }}
          >
            {voteStatus === 'sending' ? <div className="w-10 h-10 rounded-full border-4 border-white/30 border-t-white animate-spin" /> : choiceLabel}
          </div>
          {voteStatus === 'sending' ? (
            <div className="text-[30px] font-normal text-[#fbf4dc]">{choiceLabel} versturen…</div>
          ) : voteStatus === 'failed' ? (
            <>
              <div className="text-[30px] font-normal text-[#fbf4dc]">Nog niet opgeslagen</div>
              <p className={ph.text}>{voteError || 'Verbinding mislukt.'}</p>
              <button type="button" data-jef-action="vote-retry" onClick={() => void handleVote(choice)} className={ph.gold}>
                Opnieuw versturen
              </button>
              <button
                type="button"
                onClick={() => {
                  setVoteStatus('idle');
                  setVoteError(null);
                  setChoice(null);
                }}
                className={ph.link}
              >
                Andere keuze maken
              </button>
            </>
          ) : (
            <>
              <div className="text-[30px] font-normal text-[#fbf4dc]">Je bent {choiceLabel}</div>
              <p className={ph.text}>Stem binnen</p>
            </>
          )}
        </div>
      </PhoneShell>
    );
  }

  // ── Normal view: stelling + Oneens / Eens, revealed after the Display title ──
  return (
    <PhoneShell label={LABEL}>
      <h1 className={`${ph.question} transition-opacity duration-700 min-h-[72px] flex flex-col justify-center`} style={{ opacity: isReady ? 1 : 0 }}>
        {lines.map((line, idx) => (
          <span key={idx} className="block w-full">
            {line.trim()}
          </span>
        ))}
      </h1>
      {isReady ? (
        <div className="flex gap-4 w-full" style={{ animation: 'zsFadeUp 0.5s ease-out both' }}>
          {(['red', 'blue'] as const).map((c) => (
            <button
              key={c}
              onClick={() => handleVote(c)}
              data-jef-vote={c}
              className="flex-1 aspect-square rounded-3xl border-2 border-white/80 grid place-items-center shadow-xl active:scale-95 transition-transform"
              style={{ background: c === 'red' ? RED : BLUE }}
            >
              <span className="text-white text-[30px] font-extrabold uppercase tracking-wide">{c === 'red' ? 'Oneens' : 'Eens'}</span>
            </button>
          ))}
        </div>
      ) : (
        <PhoneWait title="Even geduld…" />
      )}
    </PhoneShell>
  );
};

export default PlayerView;
