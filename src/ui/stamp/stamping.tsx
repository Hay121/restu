"use client";

import { useEffect, useState } from "react";
import { StampMark } from "./stamp-mark";
import { StampTool } from "./stamp-tool";

type Props = Parameters<typeof StampMark>[0] & { isFresh: boolean };

const HIT_AT_MS = 340; // Saat alatnya menyentuh kertas, menurut keyframes hantam di globals.css.

// Bekas cap, dan bila baru saja diputuskan (isFresh), alatnya turun menghantam kertas lalu terangkat lagi. Waktunya diatur
// keyframes di globals.css: bekasnya baru tampak saat alatnya menyentuh kertas. Beri kertasnya kelas SHEET_HIT supaya ikut
// terhentak.
export function Stamping({ isFresh, className = "w-64", ...mark }: Props) {
  const [isLifted, setLifted] = useState(false); // Alatnya sudah terangkat lagi.
  // Ponsel Android ikut bergetar sebentar. Peramban menolaknya dengan peringatan bila layarnya belum pernah disentuh.
  useEffect(() => {
    if (!isFresh || !("vibrate" in navigator) || !navigator.userActivation.hasBeenActive) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => navigator.vibrate(35), HIT_AT_MS);
    return () => clearTimeout(timer);
  }, [isFresh]);
  return (
    <div className="relative w-fit">
      <StampMark {...mark} className={`${className} ${isFresh ? "motion-safe:animate-cap" : ""}`} />
      {isFresh && !isLifted && (
        <StampTool
          onAnimationEnd={() => setLifted(true)}
          className={`pointer-events-none invisible absolute inset-0 -rotate-8 motion-safe:animate-hantam motion-reduce:hidden ${className}`}
        />
      )}
    </div>
  );
}

export const SHEET_HIT = "motion-safe:animate-hentak";
