"use client";

import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import type { FaseCommonProps } from "@/types/fases";
import { getShowPack } from "../../../../../rankingengine/packs.ts";
import { getEndgameCards, getFinaleTrailerUrl } from "./endgameData";
import Stage1080, { STAGE_W } from "@/components/endgame/Stage1080";
import CardHero from "@/components/endgame/CardHero";
import RevealAnimation from "@/components/endgame/RevealAnimation";
import {
  subscribeEndgameState,
  broadcastEndgameState,
  TEAM_BADGE_COLORS,
} from "@/components/endgame/localEndgameSync";
import { ShowTrailerTitle, ShowFinaleCard } from "@/show/branding";
import { resolveDisplayMedia, useDisplayMediaOrigin } from "@/lib/displayMedia";
import type { EndgameSessionState, EndgameStage } from "@/lib/endgameSession";

const DisplayView: React.FC<FaseCommonProps> = ({ sessionId, showId }) => {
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
  const [prevScores, setPrevScores] = useState<Record<number, number>>({});
  const [displayScores, setDisplayScores] = useState<Record<number, number>>({});
  const [nrTeams, setNrTeams] = useState<number>(4);

  const trailerVideoRef = useRef<HTMLVideoElement | null>(null);
  const animRef = useRef<number | null>(null);
  const lastAnimatedKeyRef = useRef<string>("");
  const lastLocalTsRef = useRef<number>(0);

  const applySnapshot = useCallback((d: Partial<EndgameSessionState> & { nrTeams?: number }) => {
    if (d.stage) setStage(d.stage);
    if (d.activeCardId !== undefined) setActiveCardId(d.activeCardId);
    if (d.activeTeamNumber !== undefined) setActiveTeamNumber(d.activeTeamNumber);
    if (d.assignments) setAssignments(d.assignments);
    if (Array.isArray(d.usedCards)) setUsedCards(d.usedCards);
    if (typeof d.muntenEnabled === "boolean") setMuntenEnabled(d.muntenEnabled);
    if (d.scores) setScores(d.scores);
    if (d.prevScores) setPrevScores(d.prevScores);
    if (typeof d.nrTeams === "number" && d.nrTeams > 0) setNrTeams(d.nrTeams);
  }, []);

  // Instant 0ms local Presenter -> Display sync (strictly session-scoped!)
  useEffect(() => {
    if (!sessionId) return;
    return subscribeEndgameState(sessionId, (snap) => {
      lastLocalTsRef.current = Date.now();
      applySnapshot(snap);
    });
  }, [sessionId, applySnapshot]);

  // Durable server sync (/api/endgame?sessionId=...)
  useEffect(() => {
    if (!sessionId) return;
    let active = true;

    const sync = () => {
      // Skip polling overwrite for 1.5s right after a 0ms local Presenter broadcast
      if (Date.now() - lastLocalTsRef.current < 1500) return;
      fetch(`/api/endgame?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!active || !d) return;
          applySnapshot(d);
        })
        .catch(() => {});
    };

    sync();
    const timer = setInterval(sync, 900);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sessionId, applySnapshot]);

  const skipTrailer = useCallback(async () => {
    if (!sessionId) return;
    setStage("idle");
    try {
      const res = await fetch("/api/endgame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "skip_trailer", sessionId }),
      });
      if (res.ok) {
        const d = await res.json();
        applySnapshot(d);
        broadcastEndgameState(sessionId, d);
      }
    } catch {}
  }, [sessionId, applySnapshot]);

  // Trailer video autoplay on Display (silent; Presenter plays audio to speakers)
  useEffect(() => {
    if (stage !== "trailer") return;
    const tv = trailerVideoRef.current;
    if (!tv) return;
    tv.currentTime = 0;
    tv.muted = true;
    tv.volume = 0;
    tv.play().catch(() => {});
  }, [stage]);

  // Smooth munten count-up / count-down animation when muntenEnabled && stage === 'calculated'
  useEffect(() => {
    if (!muntenEnabled || stage !== "calculated" || Object.keys(prevScores).length === 0) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      lastAnimatedKeyRef.current = "";
      setDisplayScores(scores);
      return;
    }

    const animKey = `${activeTeamNumber}-${activeCardId}`;
    if (lastAnimatedKeyRef.current === animKey) return;
    lastAnimatedKeyRef.current = animKey;

    if (animRef.current) cancelAnimationFrame(animRef.current);
    const start = performance.now();
    const duration = 950;

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next: Record<number, number> = {};
      for (let n = 1; n <= nrTeams; n++) {
        const from = prevScores[n] ?? scores[n] ?? 0;
        const to = scores[n] ?? from;
        next[n] = Math.round(from + (to - from) * eased);
      }
      setDisplayScores(next);
      if (p < 1) animRef.current = requestAnimationFrame(tick);
    };

    animRef.current = requestAnimationFrame(tick);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [muntenEnabled, stage, activeTeamNumber, activeCardId, nrTeams, prevScores, scores]);

  const activeCard = useMemo(
    () => (activeCardId ? cards.find((c) => c.id === activeCardId) || null : null),
    [activeCardId, cards]
  );
  const isOutcomeVisible = stage === "revealed" || stage === "calculated";
  const pack = getShowPack(showId);

  return (
    <div
      className="fixed inset-0 w-full h-full overflow-hidden select-none flex flex-col justify-between p-6"
      style={{
        background:
          pack.branding === "creepy"
            ? "linear-gradient(135deg, #07060a 0%, #150a24 50%, #0d080c 100%)"
            : "linear-gradient(135deg, #070f29 0%, #16245c 50%, #241042 100%)",
        fontFamily: '"Barlow Semi Condensed", sans-serif',
      }}
    >
      {/* 1. Intro Trailer Overlay */}
      {stage === "trailer" && (
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
          <video
            ref={trailerVideoRef}
            src={trailerUrl}
            className="w-full h-full object-cover"
            playsInline
            autoPlay
            muted
            onTimeUpdate={(e) => {
              const vid = e.currentTarget;
              if (vid.duration > 0 && vid.duration - vid.currentTime < 0.3) {
                void skipTrailer();
              }
            }}
            onEnded={() => void skipTrailer()}
          />
          <ShowTrailerTitle
            faseKey="20/01"
            customHeading={
              pack.branding === "creepy"
                ? "FNUIKENDE FINALE"
                : pack.headings["20/01"]?.heading || "DE FINALE"
            }
          />
          <button
            type="button"
            onClick={() => void skipTrailer()}
            className="absolute bottom-6 right-6 z-50 bg-white/10 hover:bg-white/20 border border-white/30 text-white/80 hover:text-white px-5 py-2 rounded-full text-sm font-mono tracking-wider backdrop-blur-sm transition-all cursor-pointer"
          >
            Overslaan ✕ (→)
          </button>
        </div>
      )}

      {/* 2. Finale End Card Overlay ('E' shortcut — Review QR) */}
      {stage === "finale" && (
        <div className="fixed inset-0 z-50 animate-fade-in">
          <ShowFinaleCard />
        </div>
      )}

      {/* 3. Active Card Hero / Shatter Reveal on 1920x1080 Stage, OR 8-Card Grid */}
      {activeCard && stage !== "idle" && stage !== "trailer" && stage !== "finale" ? (
        <Stage1080>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 56,
              width: STAGE_W,
              display: "flex",
              justifyContent: "center",
              zIndex: 25,
            }}
          >
            {activeTeamNumber > 0 ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  padding: "12px 36px 12px 18px",
                  borderRadius: 22,
                  background: "#0f1d4aee",
                  border: "3px solid rgba(255,255,255,0.85)",
                  boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
                }}
              >
                <span
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 999,
                    border: "3px solid #fff",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 38,
                    fontWeight: 800,
                    color: "#0a1638",
                    backgroundColor: TEAM_BADGE_COLORS[activeTeamNumber] || "#ffd76a",
                  }}
                >
                  {activeTeamNumber}
                </span>
                <div>
                  {!isOutcomeVisible && (
                    <div
                      style={{
                        fontSize: 22,
                        fontWeight: 600,
                        letterSpacing: "0.18em",
                        textTransform: "uppercase",
                        color: "#ffd76a",
                      }}
                    >
                      Gekozen voor
                    </div>
                  )}
                  <div style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1, color: "#fbf4dc" }}>
                    Team {activeTeamNumber}
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: "14px 36px",
                  borderRadius: 22,
                  background: "#0f1d4acc",
                  border: "2px solid rgba(255,215,106,0.45)",
                  fontSize: 40,
                  fontWeight: 600,
                  color: "#fbf4dc",
                }}
              >
                Welk team krijgt deze prachtige kaart?
              </div>
            )}
          </div>

          {isOutcomeVisible ? (
            <RevealAnimation
              key={`${activeCard.id}-${activeTeamNumber}`}
              card={activeCard}
              withAudio={false}
            />
          ) : (
            <CardHero card={activeCard} preloadAudio={false} />
          )}
        </Stage1080>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
          <div className="text-center mb-4">
            <span className="text-amber-400 text-xs font-mono tracking-[0.28em] uppercase block mb-0.5">
              De Grote Ontknoping · Muntenverdeling
            </span>
            <h2
              className="text-white text-3xl md:text-5xl font-bold uppercase tracking-wider"
              style={{
                fontFamily:
                  pack.branding === "creepy"
                    ? "var(--show-font-display)"
                    : '"Barlow Semi Condensed", sans-serif',
                textShadow: "0 4px 20px rgba(0,0,0,0.65)",
              }}
            >
              Kies een Kaart
            </h2>
          </div>

          <div
            className={`grid grid-cols-4 grid-rows-2 gap-[1.4vw] place-content-center w-[80vw] mx-auto ${
              muntenEnabled ? "max-h-[68vh]" : "max-h-[78vh]"
            }`}
          >
            {cards.map((card) => {
              const isRevealed = usedCards.includes(card.id);
              const imgUrl = resolveDisplayMedia(card.image, mediaOrigin);
              const plainOutcome = `${card.line1} ${card.line2.replace(/<[^>]+>/g, "")}`;

              return (
                <div
                  key={card.id}
                  data-endgame-card={card.id}
                  data-endgame-used={isRevealed ? "1" : "0"}
                  className={`relative w-[min(17.5vw,34vh)] aspect-square justify-self-center self-center rounded-2xl border-2 overflow-hidden bg-[#070f29] transition-all duration-300 shadow-2xl ${
                    isRevealed
                      ? "border-white/25 opacity-35 grayscale-[60%]"
                      : "border-white/80"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imgUrl}
                    alt={card.name}
                    className={`w-full h-full object-cover ${isRevealed ? "blur-[2px]" : ""}`}
                  />
                  {isRevealed && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#070f29] via-[#070f29]/90 to-transparent px-2 pt-6 pb-2 text-center">
                      <div className="text-[clamp(12px,1.05vw,21px)] font-bold text-[#ffd76a] leading-tight uppercase">
                        {plainOutcome}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Optional Live Munten Scoreboard Bar (when enabled by Presenter) */}
      {muntenEnabled && stage !== "trailer" && stage !== "finale" && (
        <div className="relative z-30 rounded-2xl bg-[#0f1d4a]/90 border border-white/15 p-[0.6vw] flex-none">
          <div
            className="grid gap-[0.6vw]"
            style={{
              gridTemplateColumns: `repeat(${Math.min(4, Math.max(2, nrTeams))}, minmax(0, 1fr))`,
            }}
          >
            {(() => {
              const teamNums = Array.from({ length: nrTeams }, (_, i) => i + 1);
              const vals = teamNums.map((n) => displayScores[n] ?? scores[n] ?? 0);
              const maxScore = Math.max(...vals);
              const minScore = Math.min(...vals);
              const hasSpread = maxScore > minScore;

              return teamNums.map((n) => {
                const shown = displayScores[n] ?? scores[n] ?? 0;
                const prev = prevScores[n];
                const delta = stage === "calculated" && prev !== undefined ? (scores[n] ?? 0) - prev : 0;
                const isHighest = hasSpread && shown === maxScore;
                const isLowest = hasSpread && shown === minScore;
                const color = TEAM_BADGE_COLORS[n] || "#ffd76a";

                return (
                  <div
                    key={n}
                    className={`relative flex items-center justify-between gap-2 rounded-xl px-3 py-2 transition-all duration-300 ${
                      delta > 0
                        ? "border-[3px] bg-[#16296a] border-[#ffd76a] shadow-[0_0_24px_rgba(255,215,106,0.5)] scale-[1.02]"
                        : delta < 0
                        ? "border-[3px] bg-[#3b1219] border-[#e8452a]"
                        : activeTeamNumber === n
                        ? "border-[3px] bg-[#16296a] border-white"
                        : isHighest
                        ? "border-[3px] bg-[#ffd76a]/20 border-[#ffd76a]"
                        : isLowest
                        ? "border-2 bg-[#e8452a]/20 border-[#ff5a3d]"
                        : "border-2 bg-[#070f29]/80 border-white/15"
                    }`}
                  >
                    {isHighest && (
                      <span className="absolute -top-2.5 right-3 z-20 px-2 py-0.5 rounded-full bg-[#ffd76a] text-[#070f29] font-extrabold uppercase tracking-wider text-[11px] leading-none shadow">
                        ★ MEESTE MUNTEN
                      </span>
                    )}
                    {isLowest && (
                      <span className="absolute -top-2.5 right-3 z-20 px-2 py-0.5 rounded-full bg-[#e8452a] text-white font-extrabold uppercase tracking-wider text-[11px] leading-none shadow">
                        ▼ MINSTE
                      </span>
                    )}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-full border-2 border-white grid place-items-center font-black text-lg text-[#070f29] flex-none"
                        style={{ backgroundColor: color }}
                      >
                        {n}
                      </span>
                      <div>
                        <span className="text-xl font-bold text-white">Team {n}</span>
                        {delta !== 0 && (
                          <span
                            className={`ml-2 text-sm font-extrabold ${
                              delta > 0 ? "text-emerald-300" : "text-red-300"
                            }`}
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-2xl font-black text-[#ffd76a]">🪙 {shown}</span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

export default DisplayView;
