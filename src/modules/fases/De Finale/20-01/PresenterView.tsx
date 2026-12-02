"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FaseCommonProps } from "@/types/fases";
import { getEndgameCards, getFinaleTrailerUrl } from "./endgameData";
import {
  preloadEndgameSfx,
  playEndgameRevealSuite,
  playEndgameSfx,
} from "@/components/endgame/sfx";
import {
  broadcastEndgameState,
  TEAM_BADGE_COLORS,
} from "@/components/endgame/localEndgameSync";
import { resolveDisplayMedia, useDisplayMediaOrigin } from "@/lib/displayMedia";
import type { EndgameSessionState, EndgameStage } from "@/lib/endgameSession";

const PresenterView: React.FC<FaseCommonProps> = ({ sessionId, showId }) => {
  const mediaOrigin = useDisplayMediaOrigin();
  const cards = useMemo(() => getEndgameCards(showId), [showId]);
  const trailerUrl = useMemo(
    () => resolveDisplayMedia(getFinaleTrailerUrl(showId), mediaOrigin),
    [showId, mediaOrigin]
  );

  const [stage, setStage] = useState<EndgameStage>("trailer");
  const [activeCardId, setActiveCardId] = useState<string>("");
  const [activeTeamNumber, setActiveTeamNumber] = useState<number>(0);
  const [assignments, setAssignments] = useState<Record<number, string>>({});
  const [usedCards, setUsedCards] = useState<string[]>([]);
  const [muntenEnabled, setMuntenEnabled] = useState<boolean>(false);
  const [scores, setScores] = useState<Record<number, number>>({});
  const [nrTeams, setNrTeams] = useState<number>(4);
  const [endgameError, setEndgameError] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const trailerAudioRef = useRef<HTMLAudioElement | null>(null);
  const stopRevealSfxRef = useRef<(() => void) | null>(null);
  const stopLawineboysRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void preloadEndgameSfx();
    return () => {
      stopRevealSfxRef.current?.();
      stopLawineboysRef.current?.();
    };
  }, []);

  const applyAndBroadcast = useCallback(
    (d: Partial<EndgameSessionState> & { nrTeams?: number }, broadcast = false) => {
      if (d.stage) setStage(d.stage);
      if (d.activeCardId !== undefined) setActiveCardId(d.activeCardId);
      if (d.activeTeamNumber !== undefined) setActiveTeamNumber(d.activeTeamNumber);
      if (d.assignments) setAssignments(d.assignments);
      if (Array.isArray(d.usedCards)) setUsedCards(d.usedCards);
      if (typeof d.muntenEnabled === "boolean") setMuntenEnabled(d.muntenEnabled);
      if (d.scores) setScores(d.scores);
      if (typeof d.nrTeams === "number" && d.nrTeams > 0) setNrTeams(d.nrTeams);
      if (broadcast && sessionId && d.stage) {
        broadcastEndgameState(sessionId, d as EndgameSessionState);
      }
    },
    [sessionId]
  );

  const loadEndgame = useCallback(() => {
    if (!sessionId) return;
    fetch(`/api/endgame?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Finale tijdelijk niet beschikbaar.");
        setEndgameError(null);
        applyAndBroadcast(d, false);
      })
      .catch((error) => setEndgameError(error.message || "Verbinding met de finale verloren."));
  }, [sessionId, applyAndBroadcast]);

  useEffect(() => {
    loadEndgame();
  }, [loadEndgame]);

  // Play trailer audio on Presenter MacBook when in trailer stage
  useEffect(() => {
    const ta = trailerAudioRef.current;
    if (!ta) return;
    if (stage === "trailer") {
      ta.currentTime = 0;
      ta.volume = 1;
      ta.muted = false;
      ta.play().catch(() => {});
    } else {
      ta.pause();
    }
  }, [stage]);

  // Play WebAudio SFX on Presenter MacBook (shatter on 'revealed', Lawineboys on 'finale')
  const prevStageRef = useRef<EndgameStage>(stage);
  useEffect(() => {
    const prev = prevStageRef.current;
    prevStageRef.current = stage;
    if (prev === stage) return;

    if (stage === "revealed") {
      stopRevealSfxRef.current?.();
      stopRevealSfxRef.current = playEndgameRevealSuite();
    } else if (stage !== "calculated") {
      stopRevealSfxRef.current?.();
      stopRevealSfxRef.current = null;
    }

    if (stage === "finale") {
      stopLawineboysRef.current?.();
      stopLawineboysRef.current = playEndgameSfx("lawineboys", 0.95, 0, 0);
    } else {
      stopLawineboysRef.current?.();
      stopLawineboysRef.current = null;
    }
  }, [stage]);

  const postEndgameAction = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!sessionId || busy) return;
      setBusy(true);
      try {
        const res = await fetch("/api/endgame", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, showVariant: showId, ...payload }),
        });
        const d = await res.json();
        if (!res.ok) {
          setEndgameError(d.error || "Finale tijdelijk niet beschikbaar. Probeer opnieuw.");
          return;
        }
        setEndgameError(null);
        applyAndBroadcast(d, true);
      } catch {
        setEndgameError("Verbinding met de finale verloren. Probeer opnieuw.");
      } finally {
        setBusy(false);
      }
    },
    [sessionId, showId, busy, applyAndBroadcast]
  );

  const advance = useCallback(() => postEndgameAction({ action: "advance" }), [postEndgameAction]);
  const triggerFinale = useCallback(() => postEndgameAction({ action: "finale" }), [postEndgameAction]);
  const replayTrailer = useCallback(() => postEndgameAction({ action: "trailer" }), [postEndgameAction]);

  const handleReset = useCallback(() => {
    if (window.confirm("Alle Finale-kaarten resetten? Dit wist alle gespeelde kaarten en keuzes.")) {
      void postEndgameAction({ action: "reset" });
    }
  }, [postEndgameAction]);

  const handleToggleMunten = () => {
    const nextEnabled = !muntenEnabled;
    const defaultScores: Record<number, number> = { ...scores };
    for (let t = 1; t <= nrTeams; t++) {
      if (defaultScores[t] === undefined) defaultScores[t] = 10;
    }
    void postEndgameAction({
      action: "set_munten",
      muntenEnabled: nextEnabled,
      scores: defaultScores,
    });
  };

  const handleMuntenInput = (teamNum: number, val: string) => {
    const parsed = Math.max(0, parseInt(val || "0", 10) || 0);
    const nextScores = { ...scores, [teamNum]: parsed };
    setScores(nextScores);
    void postEndgameAction({
      action: "set_munten",
      muntenEnabled: true,
      scores: nextScores,
    });
  };

  // Keyboard shortcuts matching /pub + RankingNW Flic button ('ArrowRight', '1', ' ', 'E', 'R')
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === "e" || e.key === "E") {
        e.preventDefault();
        e.stopImmediatePropagation();
        void triggerFinale();
        return;
      }
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleReset();
        return;
      }
      if (e.key === "ArrowRight" || e.key === "]" || e.key === "PageDown" || e.key === " " || e.key === "1") {
        if (
          stage === "trailer" ||
          stage === "card_selected" ||
          stage === "team_assigned" ||
          stage === "revealed" ||
          stage === "calculated"
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          void advance();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [stage, advance, triggerFinale, handleReset]);

  const advanceLabel =
    stage === "trailer"
      ? "→ Naar Kaarten"
      : stage === "card_selected" || stage === "team_assigned"
      ? "→ Onthul Uitkomst"
      : stage === "revealed"
      ? muntenEnabled && activeTeamNumber > 0
        ? "→ Bereken Munten"
        : "→ Volgende Kaart"
      : stage === "calculated"
      ? "→ Volgende Kaart"
      : null;

  const teamNumbers = Array.from({ length: nrTeams }, (_, i) => i + 1);

  return (
    <div
      className="w-full h-full flex flex-col select-none overflow-hidden p-3 gap-2.5 bg-[#0b132e] text-white"
      style={{ fontFamily: '"Barlow Semi Condensed", sans-serif' }}
    >
      {endgameError && <div role="alert" className="shrink-0 rounded bg-red-800 px-3 py-2 font-bold">{endgameError} <button type="button" className="underline" onClick={loadEndgame}>Opnieuw proberen</button></div>}
      <audio ref={trailerAudioRef} src={trailerUrl} preload="auto" />

      {/* Top instruction & action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/15 shrink-0">
        <div className="text-sm md:text-base font-bold uppercase tracking-wider text-[#ffd76a]">
          {stage === "trailer" && "🎬 Finale Trailer speelt — Druk op → voor het 8-kaarten overzicht"}
          {stage === "idle" && "1. Klik op de kaart die de teamleider kiest"}
          {stage === "card_selected" && "2. Klik welk team deze kaart krijgt (of druk direct op →)"}
          {stage === "team_assigned" && `3. Gekozen voor Team ${activeTeamNumber} — Druk op → om te onthullen!`}
          {stage === "revealed" && "4. Uitkomst zichtbaar op Display — Druk op → voor vervolg"}
          {stage === "calculated" && "5. Munten bijgewerkt — Druk op → voor volgende kaart"}
          {stage === "finale" && "★ Eindkaart actief (Review QR op scherm + Review & Foto-app op telefoons)"}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {advanceLabel && (
            <button
              type="button"
              onClick={() => void advance()}
              disabled={busy}
              className="px-4 py-1.5 rounded-lg bg-gradient-to-b from-[#ffd76a] to-[#f2b84b] text-[#070f29] text-xs md:text-sm font-black shadow cursor-pointer active:scale-95"
            >
              {advanceLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => void replayTrailer()}
            disabled={busy}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
              stage === "trailer"
                ? "bg-orange-600 border-orange-300 text-white"
                : "bg-[#16296a] border-white/25 text-white/90 hover:bg-[#1f3685]"
            }`}
          >
            🎬 Trailer
          </button>
          <button
            type="button"
            onClick={handleToggleMunten}
            disabled={busy}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
              muntenEnabled
                ? "bg-emerald-600 border-emerald-300 text-white"
                : "bg-[#16296a] border-white/25 text-white/80 hover:bg-[#1f3685]"
            }`}
            title="Toon optionele live munten-balk onderaan het grote scherm"
          >
            🪙 Munten: {muntenEnabled ? "AAN" : "FYSIEK"}
          </button>
          <button
            type="button"
            onClick={() => void triggerFinale()}
            disabled={busy}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
              stage === "finale"
                ? "bg-[#ffd76a] border-white text-[#070f29]"
                : "bg-purple-900/70 border-purple-400/60 text-purple-100 hover:bg-purple-800"
            }`}
          >
            {stage === "finale" ? "⏹ Sluit Eindkaart (E)" : "★ Eindkaart (E)"}
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={busy}
            className="px-2.5 py-1.5 rounded-lg bg-red-950/70 hover:bg-red-800 border border-red-500/40 text-xs text-red-100 font-bold cursor-pointer"
          >
            Reset (R)
          </button>
        </div>
      </div>

      {/* Team Picker + Optional Munten Editor Bar */}
      <div
        className="grid gap-1.5 shrink-0"
        style={{ gridTemplateColumns: `repeat(${Math.min(8, Math.max(2, nrTeams))}, minmax(0, 1fr))` }}
      >
        {teamNumbers.map((n) => {
          const isTarget = activeTeamNumber === n;
          const canAssign = Boolean(activeCardId) && stage !== "revealed" && stage !== "calculated";
          const color = TEAM_BADGE_COLORS[n] || "#ffd76a";

          return (
            <div
              key={n}
              className={`p-1.5 rounded-xl border-2 flex items-center justify-between gap-1.5 transition ${
                isTarget
                  ? "bg-[#16296a] border-[#ffd76a] ring-2 ring-[#ffd76a]/40"
                  : canAssign
                  ? "bg-[#070f29]/85 border-white/30 hover:border-[#ffd76a]"
                  : "bg-[#070f29]/55 border-white/10 opacity-75"
              }`}
            >
              <button
                type="button"
                disabled={!canAssign || busy}
                onClick={() => void postEndgameAction({ action: "assign_team", teamNumber: n, cardId: activeCardId })}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
              >
                <span
                  className="w-6 h-6 rounded-full border border-white grid place-items-center font-black text-xs text-[#070f29] flex-none"
                  style={{ backgroundColor: color }}
                >
                  {n}
                </span>
                <span className="text-xs font-bold text-[#fbf4dc] truncate">Team {n}</span>
              </button>

              {muntenEnabled && (
                <input
                  type="number"
                  min={0}
                  value={scores[n] ?? 10}
                  onChange={(e) => handleMuntenInput(n, e.target.value)}
                  className="w-12 bg-black/50 border border-white/25 rounded px-1 py-0.5 text-right text-xs font-bold text-[#ffd76a]"
                  title={`Munten Team ${n}`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* 8 Visual Show-Pack Cards Grid (2x4, zero scrolling) */}
      <div className="flex-1 min-h-0 grid grid-cols-4 grid-rows-2 gap-2.5 overflow-hidden">
        {cards.map((card) => {
          const isFeatured = activeCardId === card.id;
          const isCardUsed = usedCards.includes(card.id);
          const assignedEntry = Object.entries(assignments).find(([, cid]) => cid === card.id);
          const assignedTeamNum = assignedEntry ? Number(assignedEntry[0]) : 0;
          const imgUrl = resolveDisplayMedia(card.image, mediaOrigin);
          const plainOutcome = `${card.line1} · ${card.line2.replace(/<[^>]+>/g, "")}`;

          return (
            <button
              key={card.id}
              type="button"
              disabled={busy || isCardUsed}
              onClick={() => void postEndgameAction({ action: "select_card", cardId: card.id })}
              className={`relative rounded-xl border-2 overflow-hidden bg-[#070f29] flex flex-col h-full w-full text-left transition cursor-pointer ${
                isFeatured && !isCardUsed
                  ? "border-[#ffd76a] ring-2 ring-[#ffd76a]/60 scale-[1.01]"
                  : isCardUsed
                  ? "border-white/15 opacity-30 grayscale cursor-not-allowed"
                  : assignedTeamNum
                  ? "border-white/60"
                  : "border-white/20 hover:border-[#ffd76a]/70"
              }`}
            >
              <div className="relative flex-1 min-h-0 w-full bg-[#070f29]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imgUrl} alt={card.name} className="w-full h-full object-cover" />
                {assignedTeamNum > 0 && (
                  <span
                    className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full border border-white text-[11px] font-black text-[#070f29] shadow"
                    style={{ backgroundColor: TEAM_BADGE_COLORS[assignedTeamNum] || "#ffd76a" }}
                  >
                    Team {assignedTeamNum}
                  </span>
                )}
              </div>
              <div className="px-2 py-1 bg-[#070f29] w-full text-center border-t border-white/10 shrink-0">
                <div className="text-xs font-bold text-white truncate">{card.name}</div>
                <div className="text-[11px] font-medium text-[#ffd76a] truncate">{plainOutcome}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default PresenterView;
