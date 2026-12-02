'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { KrakendeState, KrakendePhase } from '@/modules/krakende-karakters/types';
import * as krakendeLogic from '@/modules/krakende-karakters/logic';
import { krakendeVoteService, KrakendeVote } from '@/lib/pocketbase';

interface KrakendePresenterProps {
  sessionId: string;
  state: KrakendeState;
  onStateChange: (state: KrakendeState) => void;
  totalPlayers: number;
}

export default function KrakendePresenter({
  sessionId,
  state,
  onStateChange,
  totalPlayers,
}: KrakendePresenterProps) {
  // Keyboard shortcuts (1: 13/02 pos voting, 2: 13/03 neg voting, 3: 13/04 pos results, 4: 13/05 neg results)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const phaseMap: Record<string, KrakendePhase> = {
        '1': 'positive-voting',
        '2': 'negative-voting',
        '3': 'positive-results',
        '4': 'negative-results',
      };

      const targetPhase = phaseMap[e.key];
      if (targetPhase) {
        krakendeLogic.setPhase(sessionId, state, targetPhase).then(onStateChange);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sessionId, state, onStateChange]);

  const handleReset = () => {
    if (window.confirm('Weet je zeker dat je alle keuzes wilt wissen en wilt herstarten?')) {
      krakendeVoteService.clearVotes(sessionId).catch(() => {});
      krakendeLogic.resetState(sessionId, state).then(onStateChange);
    }
  };

  // Poll live votes from krakende_votes collection
  const [posVotes, setPosVotes] = useState<KrakendeVote[]>([]);
  const [negVotes, setNegVotes] = useState<KrakendeVote[]>([]);
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const [pos, neg] = await Promise.all([
          krakendeVoteService.getVotes(sessionId, 'positive'),
          krakendeVoteService.getVotes(sessionId, 'negative'),
        ]);
        if (!active) return;
        setPosVotes(pos);
        setNegVotes(neg);
      } catch {
        /* silent */
      }
    };
    poll();
    const timer = setInterval(poll, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sessionId]);

  const isPositive = state.phase.includes('positive');
  const isResults = state.phase.endsWith('-results');
  const activeVotes = isPositive ? posVotes : negVotes;

  // Map votes by trait_id for fast lookup
  const votesByTrait = useMemo(() => {
    const map = new Map<string, KrakendeVote[]>();
    activeVotes.forEach((v) => {
      const arr = map.get(v.trait_id) || [];
      arr.push(v);
      map.set(v.trait_id, arr);
    });
    return map;
  }, [activeVotes]);

  const currentSubmissions = activeVotes.length;

  const PHASE_BUTTONS: { phase: KrakendePhase; label: string }[] = [
    { phase: 'positive-voting', label: '24 Goede · stemmen' },
    { phase: 'negative-voting', label: '24 Minder goede · stemmen' },
    { phase: 'positive-results', label: 'Goede · resultaten' },
    { phase: 'negative-results', label: 'Minder goede · resultaten' },
  ];

  return (
    <div className="flex flex-col gap-3" style={{ fontFamily: '"Barlow Semi Condensed", sans-serif' }}>
      {/* Control bar (Pub style): phase switcher, vote counter, reset */}
      <div className="bg-[#0f1d4a] px-4 py-3 rounded-xl border border-[#ffffff14] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ffc857]" style={{ fontFamily: '"Barlow Condensed", sans-serif' }}>
            Krakende Karakters
          </span>
          <div className="flex items-center gap-1.5">
            {PHASE_BUTTONS.map((b, i) => {
              const active = state.phase === b.phase;
              return (
                <button
                  key={b.phase}
                  onClick={() => krakendeLogic.setPhase(sessionId, state, b.phase).then(onStateChange)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold uppercase tracking-wide border transition-colors ${
                    active
                      ? 'bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-[#ff2d86] text-white shadow-[0_0_14px_#ff2d8655]'
                      : 'bg-[#16296a] border-[#ffffff22] text-[#e9dfc2] hover:border-[#ffc857]'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-md grid place-items-center font-mono text-[11px] ${active ? 'bg-black/25' : 'bg-[#ffffff12] text-[#ffc857]'}`}>{i + 1}</span>
                  {b.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#ffffff0d] text-[#e9dfc2]">
            <i className={`w-2 h-2 rounded-full ${isResults ? 'bg-[#a99f86]' : 'bg-[#ffc857] shadow-[0_0_8px_#ffc857] animate-pulse'}`} />
            {isPositive ? 'Goede' : 'Minder goede'} · gestemd
            <span className="font-mono tabular-nums text-[#fbf4dc]">{currentSubmissions}/{totalPlayers || '–'}</span>
          </span>
          <button
            onClick={handleReset}
            className="text-xs font-semibold px-3 py-1 rounded-lg border border-[#ff2d86]/70 text-[#ff2d86] hover:bg-[#ff2d86]/10 transition-colors"
            title="Herstart en wis alle ontvangen keuzes"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
