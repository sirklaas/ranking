"use client";

import { useEffect, useState, type ReactNode } from "react";

export const STAGE_W = 1920;
export const STAGE_H = 1080;

/**
 * Full-viewport 1920x1080 design stage, scaled to fit.
 * Card, shatter shards, ticket and sparkles share exact stage coordinates.
 */
export default function Stage1080({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  return (
    <div className="fixed inset-0 z-[20] pointer-events-none overflow-hidden">
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "calc(50% - 2vh)",
          width: STAGE_W,
          height: STAGE_H,
          transform: `translate(-50%, -50%) scale(${scale})`,
          visibility: scale ? "visible" : "hidden",
        }}
      >
        {children}
      </div>
    </div>
  );
}
