'use client';

import React, { useState, useEffect } from 'react';
import { KrakendeState } from '@/modules/krakende-karakters/types';
import { getTraitLabel, splitLabelForTwoLines } from '@/modules/krakende-karakters/logic';

interface KrakendePlayerProps {
  state: KrakendeState;
  sessionId?: string;
  playerId: string;
  playerName: string;
  teamNumber: number;
  onSubmitChoice: (traitId: string) => Promise<{ ok: boolean; error?: string }> | boolean | void;
}

export default function KrakendePlayer({
  state,
  sessionId,
  playerId,
  playerName,
  teamNumber,
  onSubmitChoice,
}: KrakendePlayerProps) {
  const isPositive = state.phase === 'positive-voting';
  const isNegative = state.phase === 'negative-voting';
  const isVoting = isPositive || isNegative;
  const isRevealPhase = state.phase === 'positive-results' || state.phase === 'negative-results';

  const traits = isPositive || state.phase === 'positive-results'
    ? state.positiveTraits
    : state.negativeTraits;

  // Find this player's existing submission
  const mySub = state.submissions.find((s) => s.playerId === playerId);
  const myChoice = isPositive || state.phase === 'positive-results'
    ? mySub?.positiveTrait
    : mySub?.negativeTrait;

  const [selected, setSelected] = useState<string | null>(myChoice || null);
  const [submitted, setSubmitted] = useState(!!myChoice);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'sending' | 'saved' | 'failed'>(myChoice ? 'saved' : 'idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [showReveal, setShowReveal] = useState(false);

  // Orientation tracking: portrait vs landscape
  const [isLandscape, setIsLandscape] = useState(false);
  useEffect(() => {
    const updateOrientation = () => {
      if (typeof window !== 'undefined') {
        setIsLandscape(window.innerWidth > window.innerHeight);
      }
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  // Persistence keys
  const LS_POS = `krakende_${sessionId}_${playerId}_pos`;
  const LS_NEG = `krakende_${sessionId}_${playerId}_neg`;

  // Restore from localStorage if session is missing the choice
  const [localPos, setLocalPos] = useState<string | null>(null);
  const [localNeg, setLocalNeg] = useState<string | null>(null);

  useEffect(() => {
    setLocalPos(localStorage.getItem(LS_POS));
    setLocalNeg(localStorage.getItem(LS_NEG));
  }, [LS_POS, LS_NEG]);

  const effectiveChoice = myChoice || (isPositive || state.phase === 'positive-results' ? localPos : localNeg);

  // Reset picked state when switching around
  useEffect(() => {
    const resChoice = isPositive || state.phase === 'positive-results'
      ? mySub?.positiveTrait
      : mySub?.negativeTrait;
    const finalChoice = resChoice || (isPositive || state.phase === 'positive-results' ? localStorage.getItem(LS_POS) : localStorage.getItem(LS_NEG));
    setSelected(finalChoice || null);
    setSubmitted(!!finalChoice);
    setSubmitStatus(finalChoice ? 'saved' : 'idle');
    setSubmitError(null);
  }, [state.phase, mySub?.positiveTrait, mySub?.negativeTrait, isPositive, LS_POS, LS_NEG]);

  // Only reset popup/reveal visibility when the actual phase changes
  useEffect(() => {
    setShowConfirmation(false);
    setShowReveal(false);
    setSubmitError(null);
  }, [state.phase]);

  const handleSelect = (traitId: string) => {
    if (submitted || submitStatus === 'sending') return;
    setSelected(traitId);
    setSubmitError(null);
    if (submitStatus === 'failed') setSubmitStatus('idle');
  };

  const handleConfirm = async () => {
    if (!selected || submitted || submitStatus === 'sending') return;
    setSubmitStatus('sending');
    setSubmitError(null);

    try {
      const outcome = await onSubmitChoice(selected);
      const isOk =
        outcome === undefined ||
        outcome === true ||
        (typeof outcome === 'object' && outcome !== null && outcome.ok === true);

      if (!isOk) {
        setSubmitStatus('failed');
        setSubmitError(
          (typeof outcome === 'object' && outcome?.error) ||
            'Keuze kon niet worden opgeslagen. Controleer je verbinding en probeer opnieuw.'
        );
        return;
      }

      // Persist local receipt ONLY after verified server acknowledgement
      if (isPositive) {
        localStorage.setItem(LS_POS, selected);
        setLocalPos(selected);
      } else if (isNegative) {
        localStorage.setItem(LS_NEG, selected);
        setLocalNeg(selected);
      }

      setSubmitStatus('saved');
      setSubmitted(true);
      setShowConfirmation(true);
    } catch {
      setSubmitStatus('failed');
      setSubmitError('Verbinding mislukt. Tik op Opnieuw versturen.');
    }
  };

  // Clear localStorage when game is reset:
  // 1. Transitioning FROM results back to voting (new round)
  // 2. Fresh reset detected (completedPhases empty + positive-voting = presenter hit reset)
  const prevPhaseRef = React.useRef(state.phase);
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;
    const fromResults = prev === 'negative-results' || prev === 'positive-results';
    const freshReset = state.phase === 'positive-voting' && (state.completedPhases || []).length === 0;
    if (state.phase === 'positive-voting' && (fromResults || freshReset)) {
      localStorage.removeItem(LS_POS);
      localStorage.removeItem(LS_NEG);
      setLocalPos(null);
      setLocalNeg(null);
      setSelected(null);
      setSubmitted(false);
      setShowConfirmation(false);
    }
  }, [state.phase, state.completedPhases?.length, LS_POS, LS_NEG]);

  const selectedTrait = traits.find((t) => t.id === selected);

  const [readyForReveal, setReadyForReveal] = useState(false);
  useEffect(() => {
    setReadyForReveal(false);
    if (isRevealPhase) {
      const timer = setTimeout(() => setReadyForReveal(true), 1000);
      return () => clearTimeout(timer);
    }
  }, [state.phase, isRevealPhase]);

  // ~12s delay before showing voting grid (24 traits × 0.5s = 12s on display)
  const [votingReady, setVotingReady] = useState(false);
  useEffect(() => {
    setVotingReady(false);
    if (isVoting) {
      const timer = setTimeout(() => setVotingReady(true), 12000);
      return () => clearTimeout(timer);
    }
  }, [state.phase, isVoting]);

  // Reveal Phase (Step 5/6) — button to explode trait fullscreen
  if (isRevealPhase) {
    const chosenTrait = traits.find((t) => t.id === effectiveChoice);

    if (showReveal && chosenTrait) {
      const line1 = chosenTrait.line1 || chosenTrait.nl.split(' ')[0] || chosenTrait.nl;
      const line2 =
        chosenTrait.line2 !== undefined
          ? chosenTrait.line2
          : chosenTrait.nl.split(' ').slice(1).join(' ');

      const isPositive = state.phase === 'positive-results';
      const longest = Math.max(line1.length, line2 ? line2.length : 0);

      // Strict font size clamp based on longest word to fit in 1-2 lines with zero mid-word breaking
      const fontSizeClamped = line2
        ? `clamp(1.6rem, min(calc(72vmax / ${Math.max(longest * 0.56, 5)}), calc(65vmin / 2.3)), 6.2rem)`
        : `clamp(2.0rem, min(calc(72vmax / ${Math.max(longest * 0.56, 5)}), calc(65vmin / 1.3)), 8.0rem)`;

      return (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-0 overflow-hidden select-none bg-black/95 backdrop-blur-md"
          style={{
            background: 'linear-gradient(135deg, #181829 0%, #0d0f18 100%)',
            fontFamily: '"Barlow Semi Condensed", "Barlow", sans-serif',
          }}
          onClick={() => setShowReveal(false)}
        >
          {/* 
            Two states:
            1. Portrait: rotated 90 degrees (width: 85vh, height: 85vw).
               Forces users to hold their phone sideways in landscape to show it to the audience!
            2. Landscape: no rotation (width: 85vw, height: 85vh).
               Native landscape display spanning the full wide screen without double-rotation!
          */}
          <div
            className="reveal-card rounded-3xl flex flex-col items-center justify-center p-6 text-center shadow-2xl relative"
            style={{
              position: isLandscape ? 'relative' : 'absolute',
              top: isLandscape ? 'auto' : '50%',
              left: isLandscape ? 'auto' : '50%',
              width: isLandscape ? '85vw' : '85vh',
              height: isLandscape ? '85vh' : '85vw',
              minWidth: isLandscape ? '85vw' : '85vh',
              minHeight: isLandscape ? '85vh' : '85vw',
              maxWidth: isLandscape ? '85vw' : '85vh',
              maxHeight: isLandscape ? '85vh' : '85vw',
              transform: isLandscape ? 'none' : 'translate(-50%, -50%) rotate(90deg)',
              WebkitTransform: isLandscape ? 'none' : 'translate(-50%, -50%) rotate(90deg)',
              transformOrigin: 'center center',
              WebkitTransformOrigin: 'center center',
              border: '6px solid #FFFFFF',
              background: isPositive
                ? 'linear-gradient(135deg, #fef08a 0%, #fed766 50%, #facc15 100%)'
                : 'linear-gradient(135deg, #fed7aa 0%, #fb923c 50%, #f97316 100%)',
              boxShadow: '0 0 50px rgba(255, 255, 255, 0.45), 0 20px 40px rgba(0,0,0,0.85)',
            }}
          >
            {/* Massive bold text - Barlow Semi Condensed 900 (NOT Barlow 400), uppercase, strictly 1-2 lines */}
            <div
              className="uppercase tracking-tight leading-none w-full flex flex-col items-center justify-center select-none px-2"
              style={{
                fontFamily: '"Barlow Semi Condensed", "Barlow", sans-serif',
                fontWeight: 900,
                color: '#111827',
                fontSize: fontSizeClamped,
                lineHeight: 1.0,
              }}
            >
              <div className="w-full text-center whitespace-nowrap overflow-hidden">{line1}</div>
              {line2 && <div className="w-full text-center whitespace-nowrap overflow-hidden mt-2">{line2}</div>}
            </div>

            {/* Subtle dismiss indicator */}
            <div className="absolute bottom-3 left-0 right-0 text-center text-gray-700/60 text-xs font-semibold tracking-widest uppercase">
              Tik om te sluiten
            </div>
          </div>

          <style jsx>{`
            @media (orientation: landscape) {
              .reveal-card {
                position: relative !important;
                top: auto !important;
                left: auto !important;
                width: 85vw !important;
                height: 85vh !important;
                min-width: 85vw !important;
                min-height: 85vh !important;
                max-width: 85vw !important;
                max-height: 85vh !important;
                transform: none !important;
                -webkit-transform: none !important;
              }
            }
            @media (orientation: portrait) {
              .reveal-card {
                position: absolute !important;
                top: 50% !important;
                left: 50% !important;
                width: 85vh !important;
                height: 85vw !important;
                min-width: 85vh !important;
                min-height: 85vw !important;
                max-width: 85vh !important;
                max-height: 85vw !important;
                transform: translate(-50%, -50%) rotate(90deg) !important;
                -webkit-transform: translate(-50%, -50%) rotate(90deg) !important;
              }
            }
          `}</style>
        </div>
      );
    }

    if (!chosenTrait) {
      return (
        <div
          className="min-h-screen flex flex-col items-center justify-center p-6 text-center"
          style={{
            fontFamily: 'Barlow Semi Condensed, sans-serif',
            background: 'linear-gradient(135deg, #e66f55 0%, #e4a86f 25%, #6d8fd0 50%, #6f6fbe 75%, #7fd2cc 100%)',
          }}
        >
          <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl border border-white/20 w-full max-w-sm">
            <h2 className="text-4xl font-bold text-white mb-4">Niet gestemd</h2>
            <p className="text-white/70">
              Je hebt in deze ronde geen eigenschap gekozen. Wacht op de volgende fase.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-8"
        style={{
          fontFamily: 'Barlow Semi Condensed, sans-serif',
          background: 'linear-gradient(135deg, #e66f55 0%, #e4a86f 25%, #6d8fd0 50%, #6f6fbe 75%, #7fd2cc 100%)',
        }}
      >
        <button
          onClick={() => setShowReveal(true)}
          data-jef-action="trait-reveal"
          disabled={!readyForReveal}
          className={`w-full py-10 px-6 rounded-3xl text-4xl font-black shadow-2xl transition-transform border-4 border-white ${readyForReveal ? 'active:scale-95 animate-pulse' : 'opacity-40 grayscale cursor-not-allowed'}`}
          style={{
            fontFamily: '"Barlow Semi Condensed", sans-serif',
            backgroundColor: !readyForReveal ? '#666' : (state.phase === 'positive-results' ? '#fed766' : '#fb923c'),
            color: '#000000',
          }}
        >
          {readyForReveal
            ? (state.phase === 'positive-results' ? 'SHOW YOUR POSITIVE' : 'SHOW YOUR NEGATIVE')
            : 'EVEN GEDULD...'}
        </button>
        <p className="text-white/60 mt-8 text-center text-lg">
          {readyForReveal
            ? 'Druk op de knop om jouw gekozen eigenschap aan de rest te laten zien!'
            : 'Wacht tot de presentator alle eigenschappen heeft laten zien...'}
        </p>
      </div>
    );
  }

  // Waiting screen while display reveals traits (6s)
  if (isVoting && !votingReady && !submitted) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{
          fontFamily: 'Barlow Semi Condensed, sans-serif',
          background: 'linear-gradient(135deg, #e66f55 0%, #e4a86f 25%, #6d8fd0 50%, #6f6fbe 75%, #7fd2cc 100%)',
        }}
      >
        <div className="text-center" style={{ animation: 'fadeHold 0.5s ease-out' }}>
          <div className="text-7xl mb-6">⏳</div>
          <h2 className="text-3xl font-bold text-white mb-2">Even geduld...</h2>
          <p className="text-white/70 text-lg">De eigenschappen worden getoond op het scherm</p>
        </div>
        <style jsx>{`
          @keyframes fadeHold {
            0% { transform: translateY(20px); opacity: 0; }
            100% { transform: translateY(0); opacity: 1; }
          }
        `}</style>
      </div>
    );
  }

  // Generic "Choice Saved" popup during voting
  if (showConfirmation || (submitted && isVoting)) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{
          fontFamily: 'Barlow Semi Condensed, sans-serif',
          background: 'linear-gradient(135deg, #e66f55 0%, #e4a86f 25%, #6d8fd0 50%, #6f6fbe 75%, #7fd2cc 100%)',
        }}
      >
        <div className="text-center" style={{ animation: 'fadeHold 0.5s ease-out' }}>
          <div className="text-7xl mb-6">{isPositive ? '✅' : '✔️'}</div>
          <h2 className="text-3xl font-bold text-white mb-2">Keuze Opgeslagen!</h2>
          <p className="text-white/70 text-lg">Wacht tot iedereen gekozen heeft...</p>
        </div>
        <style jsx>{`
          @keyframes fadeHold {
            0% { transform: translateY(20px); opacity: 0; }
            100% { transform: translateY(0); opacity: 1; }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div
      className="h-screen flex flex-col overflow-hidden"
      style={{
        fontFamily: 'Barlow Semi Condensed, sans-serif',
        background: 'linear-gradient(135deg, #e66f55 0%, #e4a86f 25%, #6d8fd0 50%, #6f6fbe 75%, #7fd2cc 100%)',
      }}
    >
      {/* Header — compact */}
      <div className="text-center py-3 px-4 shrink-0">
        <h1 className="text-white text-2xl font-bold tracking-tight uppercase" style={{ fontWeight: 700 }}>
          Krakende Karakters
        </h1>
        <h2 className="text-white/90 text-base font-medium">
          {isPositive ? 'Goede Geinige Eigenschappen' : 'Minder goede Eigenschappen'}
        </h2>
        <p className="text-white/50 text-xs">
          Kies de eigenschap die bij jou past, {playerName}
        </p>
      </div>

      {/* Trait grid — yellow gradient like presenter, dark grey Barlow text in 1 line */}
      <div className="grid grid-cols-2 gap-2.5 px-4 overflow-y-auto flex-1 pb-24 content-start">
        {traits.map((trait) => {
          const isSelected = selected === trait.id;
          return (
            <button
              key={trait.id}
              data-jef-trait={trait.id}
              onClick={() => handleSelect(trait.id)}
              disabled={submitted}
              className="rounded-xl px-2.5 py-3 text-center transition-all active:scale-95 shadow-md border-2 overflow-hidden flex items-center justify-center"
              style={{
                background: isSelected
                  ? 'linear-gradient(135deg, #fef08a 0%, #fde047 50%, #eab308 100%)'
                  : 'linear-gradient(135deg, #fef9c3 0%, #fed766 50%, #fcd34d 100%)',
                borderColor: isSelected ? '#1d4ed8' : 'rgba(0,0,0,0.2)',
                boxShadow: isSelected
                  ? '0 0 0 3px rgba(37,99,235,0.6), 0 4px 10px rgba(0,0,0,0.2)'
                  : '0 2px 5px rgba(0,0,0,0.08)',
                opacity: submitted && !isSelected ? 0.35 : 1,
              }}
            >
              <span
                className="truncate w-full block text-center"
                style={{
                  fontFamily: '"Barlow Semi Condensed", sans-serif',
                  fontWeight: 500,
                  fontSize: 'clamp(0.82rem, 3.2vw, 0.98rem)',
                  color: '#262626',
                  whiteSpace: 'nowrap',
                }}
              >
                {getTraitLabel(trait, 'nl')}
              </span>
            </button>
          );
        })}
      </div>

      {/* Confirm button / modal — fluidly moves to middle of the screen when selected */}
      {isVoting && !submitted && (
        <>
          {/* Subtle backdrop when selected so the middle button pops */}
          <div
            onClick={() => setSelected(null)}
            className={`fixed inset-0 bg-black/60 backdrop-blur-[2px] z-40 transition-opacity duration-500 ease-out ${
              selected ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          />

          <div
            className={`fixed left-4 right-4 z-50 flex flex-col items-center justify-center transition-all duration-500 ease-out ${
              selected
                ? 'top-1/2 -translate-y-1/2 pointer-events-auto scale-100 opacity-100'
                : 'top-[95%] -translate-y-full pointer-events-none scale-95 opacity-0'
            }`}
          >
            <div className="w-full max-w-sm p-6 rounded-3xl bg-gradient-to-b from-[#14236e] to-[#0A1752] border-2 border-white/70 shadow-[0_12px_45px_rgba(0,0,0,0.85)] text-center flex flex-col items-center gap-3">
              <span className="text-4xl animate-bounce">{submitStatus === 'failed' ? '⚠️' : '👉'}</span>
              <button
                onClick={() => void handleConfirm()}
                disabled={submitStatus === 'sending'}
                data-jef-action={submitStatus === 'failed' ? 'vote-retry' : 'trait-confirm'}
                className="w-full py-4 px-4 rounded-2xl text-xl font-bold transition-all active:scale-95 disabled:opacity-60 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-white border-2 border-white shadow-[0_0_25px_rgba(var(--show-highlight-rgb),0.7)]"
                style={{
                  fontFamily: '"Barlow Semi Condensed", sans-serif',
                }}
              >
                {submitStatus === 'sending' ? (
                  <span className="block text-xl font-extrabold">Bezig met opslaan…</span>
                ) : submitStatus === 'failed' ? (
                  <>
                    <span className="text-sm font-normal text-white/90 block mb-1">↻ Opnieuw versturen:</span>
                    <span className="underline block text-2xl font-black">
                      {selected ? getTraitLabel(traits.find((t) => t.id === selected)!, 'nl') : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-normal text-white/90 block mb-1">Ben je echt:</span>
                    <span className="underline block text-2xl font-black">
                      {selected ? getTraitLabel(traits.find((t) => t.id === selected)!, 'nl') : ''}
                    </span>
                  </>
                )}
              </button>
              {submitError ? (
                <div className="text-red-300 text-xs font-semibold">{submitError}</div>
              ) : (
                <div className="text-white/80 text-xs font-medium">
                  {submitStatus === 'sending'
                    ? 'Even geduld…'
                    : 'Tik op de oranje knop om te bevestigen'}
                </div>
              )}
              <button
                onClick={() => {
                  if (submitStatus === 'sending') return;
                  setSelected(null);
                  setSubmitError(null);
                  setSubmitStatus('idle');
                }}
                className="text-white/60 hover:text-white text-xs underline mt-1"
              >
                ✕ Kies een andere eigenschap
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
