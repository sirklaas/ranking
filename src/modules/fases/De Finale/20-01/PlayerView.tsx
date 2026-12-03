"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { FaseCommonProps } from "@/types/fases";
import { getEndgameCards } from "./endgameData";
import { PHONE_BG, PhoneHeader, ph } from "@/components/phone/phoneTheme";
import { buildUniversalPhotoAppUrl } from "@/lib/photoAppUrl";
import { TEAM_BADGE_COLORS } from "@/components/endgame/localEndgameSync";
import type { EndgameStage } from "@/lib/endgameSession";

interface SlimEndgameState {
  s: EndgameStage;
  c: string; // active card id
  t: number; // active team number
  n: string; // active team label
  m: string; // this phone's team assigned card id
  r: number; // this phone's team revealed?
  sc: number | null; // optional munten count
  p?: number; // photoAppDisabled flag (1 = hidden)
}

const POLL_MS = 1800;
const REVIEW_URL = "https://g.page/r/CUozJqhWiBhhEAE/review";

/**
 * Slim Dutch Finale phone view (ported from /pub).
 * Polls ~100-byte JSON with ETag / 304 Not Modified, pauses when hidden,
 * and NEVER leaks card outcomes before reveal on the big screen.
 */
const PlayerView: React.FC<FaseCommonProps> = ({
  sessionId,
  moduleStateJson,
  playerInfo,
  showId,
}) => {
  const cards = useMemo(() => getEndgameCards(showId), [showId]);

  const initialStage = useMemo<EndgameStage>(() => {
    if (!moduleStateJson) return "idle";
    try {
      const parsed = typeof moduleStateJson === "string" ? JSON.parse(moduleStateJson) : moduleStateJson;
      if (parsed?.stage) return parsed.stage as EndgameStage;
      if (parsed?.playbackState === "endtitle") return "finale";
      if (parsed?.playbackState === "paused" && parsed?.selectedCard) return "card_selected";
    } catch {}
    return "idle";
  }, [moduleStateJson]);

  const [snap, setSnap] = useState<SlimEndgameState>({
    s: initialStage,
    c: "",
    t: 0,
    n: "",
    m: "",
    r: 0,
    sc: null,
    p: 0,
  });
  const etagRef = useRef<string>("");

  const teamNumber = useMemo(() => {
    if (playerInfo?.teamNumber && playerInfo.teamNumber > 0) return playerInfo.teamNumber;
    if (typeof window !== "undefined") {
      try {
        const slot = new URLSearchParams(window.location.search).get("slot");
        const key = slot ? `rankingPlayerData_slot${slot}` : "rankingPlayerData";
        const saved = JSON.parse(localStorage.getItem(key) || "{}");
        const num = parseInt(saved.teamNumber, 10);
        if (num > 0) return num;
      } catch {}
    }
    return 0;
  }, [playerInfo?.teamNumber]);

  const playerName = useMemo(() => {
    if (playerInfo?.playerName && playerInfo.playerName !== "Speler") return playerInfo.playerName;
    if (typeof window !== "undefined") {
      try {
        const slot = new URLSearchParams(window.location.search).get("slot");
        const key = slot ? `rankingPlayerData_slot${slot}` : "rankingPlayerData";
        const saved = JSON.parse(localStorage.getItem(key) || "{}");
        if (saved.playerName) return saved.playerName;
      } catch {}
    }
    return playerInfo?.playerName || "";
  }, [playerInfo?.playerName]);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function sync() {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        try {
          const res = await fetch(
            `/api/endgame?sessionId=${encodeURIComponent(sessionId!)}&slim=1&team=${teamNumber}`,
            {
              cache: "no-store",
              headers: etagRef.current ? { "If-None-Match": etagRef.current } : {},
            }
          );
          if (active && res.status === 200) {
            etagRef.current = res.headers.get("ETag") || "";
            setSnap((await res.json()) as SlimEndgameState);
          }
        } catch {
          // Offline: retry cleanly on next tick
        }
      }
      if (active) timer = setTimeout(sync, POLL_MS);
    }

    void sync();
    const onVisible = () => {
      if (document.visibilityState === "visible" && active) {
        if (timer) clearTimeout(timer);
        void sync();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sessionId, teamNumber]);

  const myCard = snap.m ? cards.find((c) => c.id === snap.m) || null : null;
  const myRevealed = snap.r === 1 && Boolean(myCard);
  const screenCard = snap.c ? cards.find((c) => c.id === snap.c) || null : null;
  const showScreenCard =
    snap.s !== "idle" && snap.s !== "trailer" && snap.s !== "finale" && Boolean(screenCard);

  const returnToPlayer =
    typeof window !== "undefined"
      ? `${window.location.origin}/player?code=${encodeURIComponent(sessionId || "")}`
      : `/player?code=${encodeURIComponent(sessionId || "")}`;

  const photoAppHref = buildUniversalPhotoAppUrl({
    sessionId: sessionId || "",
    playerName,
    teamNumber,
    returnUrl: returnToPlayer,
    returnLabel: "Terug naar Ranking",
  });

  const renderCardBox = (card: (typeof cards)[number], showTeamPill: boolean) => (
    <div className="w-full max-w-[275px] rounded-2xl border-2 border-[#ffc857]/80 bg-[#0f1d4a] overflow-hidden shadow-[0_0_28px_rgba(255,200,87,0.35)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card.image} alt={card.name} className="w-full aspect-square object-cover" />
      {showTeamPill && snap.t > 0 && (
        <div className="p-3 bg-[#070f29]/95 border-t border-white/15">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#0f1d4a] border border-white/40 text-[15px] font-bold text-[#fbf4dc]">
            <span
              className="w-5 h-5 rounded-full grid place-items-center font-black text-[15px] text-[#070f29]"
              style={{ backgroundColor: TEAM_BADGE_COLORS[snap.t] || "#ffd76a" }}
            >
              {snap.t}
            </span>
            <span>Gekozen voor {snap.n || `Team ${snap.t}`}</span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="h-[100dvh] w-full flex flex-col justify-between text-white select-none overflow-hidden"
      style={{
        fontFamily: '"Barlow Semi Condensed", sans-serif',
        background: PHONE_BG,
      }}
    >
      <PhoneHeader />

      {/* Main Content */}
      <div className="flex-1 w-full max-w-sm mx-auto px-5 pt-8 pb-5 flex flex-col items-center justify-start text-center gap-4">
        <div className={ph.label}>
          De Finale · Laatste Kaarten
        </div>

        {snap.s === "finale" ? (
          <div className="w-full rounded-3xl border-2 border-[#ffd76a]/80 bg-[#0f1d4ae6] p-6 space-y-4 shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
            <h2 className="text-[30px] font-normal uppercase tracking-wide text-[#ffc857] leading-tight">
              Bedankt voor het spelen!
            </h2>
            <p className="text-[20px] leading-snug text-[#fbf4dc]">
              Vond je de show leuk? Geef ons een mooie beoordeling met sterren — daar help je ons enorm mee!
            </p>
            <a
              href={REVIEW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3.5 px-5 rounded-2xl bg-gradient-to-b from-[#ffe08a] via-[#ffd76a] to-[#f2b84b] border-2 border-white shadow-xl text-[#070f29] font-black text-[20px] tracking-wider uppercase active:scale-95 transition"
            >
              <span>★★★★★</span>
              <span>Ik geef VEUL sterren!</span>
            </a>

            {!snap.p && (
              <div className="pt-2 border-t border-white/15 space-y-2">
                <a
                  href={photoAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 px-5 rounded-2xl bg-[#16296a] text-[#fbf4dc] font-bold uppercase tracking-wide border border-white/40 text-[20px] active:scale-95 transition"
                >
                  <span>Photo App{teamNumber ? ` [ Team ${teamNumber} ]` : ""}</span>
                </a>
                <p className="text-[15px] text-[#ffc857] font-semibold">
                  Deel je leukste foto&apos;s en filmpjes van vandaag!
                </p>
              </div>
            )}
          </div>
        ) : showScreenCard && screenCard ? (
          renderCardBox(screenCard, true)
        ) : myRevealed && myCard ? (
          renderCardBox(myCard, false)
        ) : (
          <div className="w-full max-w-xs rounded-3xl border border-white/20 bg-[#0f1d4a]/90 p-6 space-y-3 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
            <div className="text-[30px] font-normal leading-tight text-[#fbf4dc]">
              {myCard ? "Jullie kaart ligt vast!" : "Even geduld…"}
            </div>
            <p className="text-[20px] text-white/80">
              {myCard
                ? "Wacht tot de quizmaster jullie Finale-kaart op het grote scherm onthult."
                : "De quizmaster verdeelt en onthult nu de Finale-kaarten op het grote scherm."}
            </p>
          </div>
        )}

        {snap.sc !== null && teamNumber > 0 && (
          <div className="text-[20px] text-[#0a1638] font-semibold">
            Team {teamNumber}: <span className="font-black text-[20px] text-[#ffc857]">{snap.sc} munten</span>
          </div>
        )}
      </div>

    </div>
  );
};

export default PlayerView;
