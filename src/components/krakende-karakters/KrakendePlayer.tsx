'use client';

import React, { useState, useEffect } from 'react';
import { KrakendeState } from '@/modules/krakende-karakters/types';
import { getTraitLabel, splitLabelForTwoLines } from '@/modules/krakende-karakters/logic';
import { PhoneShell, PhoneWait, ph } from '@/components/phone/phoneTheme';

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
                ? 'linear-gradient(135deg, #ffe08a 0%, #ffc857 55%, #f2a93b 100%)'
                : 'linear-gradient(135deg, #ff7ab6 0%, #ff2d86 55%, #c81e6a 100%)',
              boxShadow: '0 0 50px rgba(255, 255, 255, 0.45), 0 20px 40px rgba(0,0,0,0.85)',
            }}
          >
            {/* Massive bold text - Barlow Semi Condensed 900 (NOT Barlow 400), uppercase, strictly 1-2 lines */}
            <div
              className="uppercase tracking-tight leading-none w-full flex flex-col items-center justify-center select-none px-2"
              style={{
                fontFamily: '"Barlow Semi Condensed", "Barlow", sans-serif',
                fontWeight: 900,
                color: isPositive ? '#070f29' : '#ffffff',
                fontSize: fontSizeClamped,
                lineHeight: 1.0,
              }}
            >
              <div className="w-full text-center whitespace-nowrap overflow-hidden">{line1}</div>
              {line2 && <div className="w-full text-center whitespace-nowrap overflow-hidden mt-2">{line2}</div>}
            </div>

            {/* Subtle dismiss indicator */}
            <div className="absolute bottom-3 left-0 right-0 text-center text-black/40 text-[15px] font-semibold tracking-widest uppercase">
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

    const LABEL_R = `Ronde 3 · ${state.phase === 'positive-results' ? 'Goede' : 'Minder goede'} eigenschappen`;
    if (!chosenTrait) {
      return (
        <PhoneShell label={LABEL_R}>
          <PhoneWait done title="Niet gestemd" text="Je hebt in deze ronde geen eigenschap gekozen. Wacht op de volgende fase." />
        </PhoneShell>
      );
    }

    return (
      <PhoneShell label={LABEL_R}>
        <div className={ph.question}>{readyForReveal ? 'Laat jouw eigenschap zien!' : 'Even geduld…'}</div>
        <button
          onClick={() => setShowReveal(true)}
          data-jef-action="trait-reveal"
          disabled={!readyForReveal}
          className={`w-full py-10 px-6 rounded-3xl text-[30px] font-black uppercase tracking-wide border-2 border-white transition-transform ${
            readyForReveal ? 'active:scale-95 animate-pulse' : 'opacity-40 cursor-not-allowed'
          }`}
          style={{
            background: !readyForReveal
              ? '#16296a'
              : state.phase === 'positive-results'
              ? 'linear-gradient(160deg, #ffe08a, #f2a93b)'
              : 'linear-gradient(160deg, #ff2d86, #c81e6a)',
            color: state.phase === 'positive-results' && readyForReveal ? '#070f29' : '#ffffff',
          }}
        >
          {readyForReveal ? 'Toon mijn eigenschap' : 'Even geduld…'}
        </button>
        <p className={ph.text}>
          {readyForReveal
            ? 'Druk op de knop en houd je telefoon omhoog voor de rest!'
            : 'Wacht tot de presentator alle eigenschappen heeft laten zien…'}
        </p>
      </PhoneShell>
    );
  }

  const LABEL = `Ronde 3 · ${isPositive ? 'Goede' : 'Minder goede'} eigenschappen`;

  // Waiting screen while display reveals traits (6s)
  if (isVoting && !votingReady && !submitted) {
    return (
      <PhoneShell label={LABEL}>
        <PhoneWait title="Even geduld…" text="De eigenschappen worden getoond op het grote scherm" />
      </PhoneShell>
    );
  }

  // "Choice saved" during voting
  if (showConfirmation || (submitted && isVoting)) {
    const chosen = traits.find((t) => t.id === (selected || effectiveChoice));
    return (
      <PhoneShell label={LABEL}>
        <PhoneWait done title="Keuze opgeslagen!" text={chosen ? `${getTraitLabel(chosen, 'nl')} · wacht tot iedereen gekozen heeft` : 'Wacht tot iedereen gekozen heeft'} />
      </PhoneShell>
    );
  }


  return (
    <PhoneShell label={LABEL}>
      <div className={`${ph.question} text-[30px] shrink-0`}>Welke eigenschap past bij jou?</div>
      <div className="flex-1 min-h-0 w-full overflow-y-auto pb-2">
        <div className="grid grid-cols-2 gap-2 w-full">
          {traits.map((trait) => {
            const isSelected = selected === trait.id;
            return (
              <button
                key={trait.id}
                data-jef-trait={trait.id}
                onClick={() => handleSelect(trait.id)}
                disabled={submitted}
                className={`${isSelected ? ph.choiceOn : ph.choice} px-2.5 py-3 text-[15px] normal-case tracking-normal truncate`}
                style={{ opacity: submitted && !isSelected ? 0.35 : 1 }}
              >
                {getTraitLabel(trait, 'nl')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Confirm sheet: slides to the middle once a trait is picked */}
      {isVoting && !submitted && (
        <>
          <div
            onClick={() => setSelected(null)}
            className={`fixed inset-0 bg-black/60 z-40 transition-opacity duration-500 ease-out ${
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
            <div className={`w-full max-w-sm p-6 flex flex-col items-center gap-3 ${ph.card} bg-[#0f1d4a]`}>
              <div className={ph.label}>{submitStatus === 'failed' ? 'Nog niet opgeslagen' : 'Ben je echt'}</div>
              <div className="text-[30px] font-normal text-[#fbf4dc] leading-tight">{selectedTrait ? getTraitLabel(selectedTrait, 'nl') : ''}</div>
              <button
                onClick={() => void handleConfirm()}
                disabled={submitStatus === 'sending'}
                data-jef-action={submitStatus === 'failed' ? 'vote-retry' : 'trait-confirm'}
                className={submitStatus === 'failed' ? ph.gold : ph.primary}
              >
                {submitStatus === 'sending' ? 'Bezig met opslaan…' : submitStatus === 'failed' ? 'Opnieuw versturen' : 'Ja, dat ben ik'}
              </button>
              {submitError && <div className="text-[#ff2d86] text-[15px] font-semibold">{submitError}</div>}
              <button
                onClick={() => {
                  if (submitStatus === 'sending') return;
                  setSelected(null);
                  setSubmitError(null);
                  setSubmitStatus('idle');
                }}
                className={ph.link}
              >
                Kies een andere eigenschap
              </button>
            </div>
          </div>
        </>
      )}
    </PhoneShell>
  );
}
