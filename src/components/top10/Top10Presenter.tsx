'use client';

import React, { useEffect, useCallback, useRef } from 'react';
import { Top10State } from '@/modules/top10/types';
import * as top10Logic from '@/modules/top10/logic';
import { rankingService } from '@/lib/pocketbase';

interface Top10PresenterProps {
  sessionId: string;
  state: Top10State;
  onStateChange: (state: Top10State) => void;
}

export default function Top10Presenter({ sessionId, state, onStateChange }: Top10PresenterProps) {
  const phase = state?.currentQuestion?.phase || 'intro';
  const votes = state?.currentQuestion?.votes || [];
  const totalPlayers = state?.allPlayerNames?.length || 0;
  const votedCount = votes.length;

  const formatName = (name: string) => name.replace(/^\s*\d+[\s_-]*/, '');

  const handleStartVoting = useCallback(async () => {
    const newState = await top10Logic.startVoting(sessionId, state);
    onStateChange(newState);

    // If on trailer (17/01), jump to first question (17/05)
    if (state.currentFase === '17/01') {
      await rankingService.updateSession(sessionId, { current_fase: '17/05' });
    }
  }, [sessionId, state, onStateChange]);

  const handleShowResults = useCallback(async () => {
    const newState = await top10Logic.showResults(sessionId, state);
    onStateChange(newState);
  }, [sessionId, state, onStateChange]);

  // Auto-trigger results when all votes are in
  useEffect(() => {
    if (phase === 'voting' && votedCount >= totalPlayers && totalPlayers > 0) {
      handleShowResults();
    }
  }, [phase, votedCount, totalPlayers, handleShowResults]);

  const phaseRef = useRef(phase);
  const handleStartVotingRef = useRef(handleStartVoting);
  const handleShowResultsRef = useRef(handleShowResults);

  useEffect(() => {
    phaseRef.current = phase;
    handleStartVotingRef.current = handleStartVoting;
    handleShowResultsRef.current = handleShowResults;
  }, [phase, handleStartVoting, handleShowResults]);

  // Keyboard shortcuts: V = start voting, R = show results
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;

      const currentPhase = phaseRef.current;

      if ((e.key === 'v' || e.key === 'V') && currentPhase !== 'voting' && currentPhase !== 'results') {
        e.preventDefault();
        handleStartVotingRef.current();
      } else if ((e.key === 'r' || e.key === 'R') && currentPhase === 'voting') {
        e.preventDefault();
        handleShowResultsRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const PHASE_LABELS = {
    intro: 'Intro',
    voting: 'Stemmen',
    waiting: 'Wachten',
    results: 'Resultaten',
  };

  return (
    <div className="h-full w-full flex flex-col gap-3 min-h-0 overflow-hidden" style={{ fontFamily: 'Barlow Semi Condensed, sans-serif' }}>
      {/* Top bar */}
      <div className="bg-[#0f1d4a] border border-[#ffffff14] rounded-xl p-3 text-[#fbf4dc] shrink-0">
        <div className="flex justify-between items-center mb-2">
          <h3 className="text-xl font-semibold tracking-wide uppercase text-[#fbf4dc]">
            Top 10
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs px-2.5 py-1 rounded-full bg-[#ffffff0d] text-[#e9dfc2] uppercase tracking-wide font-semibold">
              Fase: {PHASE_LABELS[phase as keyof typeof PHASE_LABELS]}
            </span>
            <span className={`text-xs font-bold ${votedCount >= totalPlayers && totalPlayers > 0 ? 'text-[#36e4e8]' : 'text-[#ffc857]'}`}>
              Stemmen: {votedCount} / {totalPlayers || '–'}
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleStartVoting}
            disabled={phase !== 'intro'}
            className={`px-4 py-2 rounded-xl font-semibold uppercase tracking-wide text-sm transition-all flex items-center gap-2 ${
              phase !== 'intro'
                ? 'bg-[#ffffff08] text-[#a99f86]/60 border border-[#ffffff14] cursor-not-allowed'
                : 'bg-[#16296a] text-[#fbf4dc] border border-[#ffffff22] hover:border-[#ffc857] active:scale-95'
            }`}
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-black/25 text-xs font-mono font-bold">V</span>
            Start stemmen
          </button>

          <button
            onClick={handleShowResults}
            disabled={phase !== 'voting'}
            className={`px-4 py-2 rounded-xl font-semibold uppercase tracking-wide text-sm transition-all flex items-center gap-2 ${
              phase !== 'voting'
                ? 'bg-[#ffffff08] text-[#a99f86]/60 border border-[#ffffff14] cursor-not-allowed'
                : 'bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] text-white border border-[#ff2d86] shadow-[0_0_18px_#ff2d8655] active:scale-95'
            }`}
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-black/25 text-xs font-mono font-bold">R</span>
            Toon resultaten
          </button>

          {phase === 'voting' && (
            <div className="text-[#a99f86] text-xs ml-2">
              Resultaten verschijnen ook automatisch als iedereen heeft gestemd
            </div>
          )}
        </div>
      </div>

      {/* Results Preview (Keep for Presenter to see) */}
      {phase === 'results' && state?.currentQuestion?.results && state.currentQuestion.results.length > 0 && (
        <div className="bg-[#0f1d4a] border border-[#ffffff14] rounded-xl p-3 flex-1 min-h-0 flex flex-col overflow-hidden">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ffc857] mb-2 shrink-0">
            Top 10 Resultaten ({state.currentQuestion.results.length})
          </h4>
          <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pr-1">
            {state.currentQuestion.results.map((result, i) => (
              <div key={result.playerName} className="flex items-center justify-between bg-[#0a1638] border border-[#ffffff14] rounded-lg p-2 text-xs">
                <span className="text-[#fbf4dc] font-medium">{i + 1}. {formatName(result.playerName)}</span>
                <span className="text-[#36e4e8] font-bold">{result.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
