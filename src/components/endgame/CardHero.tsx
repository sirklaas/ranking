"use client";

import { useEffect } from "react";
import type { EndgameCard } from "@/modules/fases/De Finale/20-01/endgameData";
import { preloadEndgameSfx } from "./sfx";
import { resolveDisplayMedia, useDisplayMediaOrigin } from "@/lib/displayMedia";

/** Phase 1: the chosen card centred on the 1920x1080 stage, gently breathing before shatter. */
export default function CardHero({ card, preloadAudio = false }: { card: EndgameCard; preloadAudio?: boolean }) {
  const mediaOrigin = useDisplayMediaOrigin();

  useEffect(() => {
    if (preloadAudio) {
      void preloadEndgameSfx();
    }
  }, [preloadAudio]);

  return (
    <>
      <style>{`@keyframes endgame-breathe{0%,100%{transform:scale(1)}25%{transform:scale(1.02)}75%{transform:scale(.98)}}`}</style>
      <div
        style={{
          position: "absolute",
          left: 660,
          top: 240,
          width: 600,
          height: 600,
          animation: "endgame-breathe 4.2s ease-in-out infinite",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolveDisplayMedia(card.image, mediaOrigin)}
          alt={card.name}
          width={600}
          height={600}
          style={{
            width: 600,
            height: 600,
            objectFit: "cover",
            borderRadius: 16,
            border: `4px solid ${card.color || "#8B0000"}`,
            boxShadow: "0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(245,158,11,0.35)",
          }}
        />
      </div>
    </>
  );
}
