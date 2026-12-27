"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { StampMark } from "./stamp-mark";
import { jumpFrom, StampTool, type Jump } from "./stamp-tool";

type Props = Parameters<typeof StampMark>[0] & { isFresh: boolean };

const HIT_AT_MS = 420; // Saat Restu menyentuh kertas, menurut keyframes hantam di globals.css.

// Bekas cap, dan bila baru saja diputuskan (isFresh), sosok Restu di layar itu melompat ke atasnya, mengecap, lalu kembali. Waktunya
// diatur keyframes di globals.css: bekasnya baru tampak saat alasnya menyentuh kertas. Beri kertasnya kelas SHEET_HIT supaya
// ikut terhentak.
export function Stamping({ isFresh, className = "w-64", ...mark }: Props) {
  const paper = useRef<HTMLDivElement>(null);
  const [jump, setJump] = useState<Jump | null>(null); // Selama ia melompat.
  // Sebelum layarnya digambar, supaya semua geraknya mulai bersamaan.
  useLayoutEffect(() => {
    if (!isFresh || !paper.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setJump(jumpFrom(document.querySelector("[data-sosok]")?.getBoundingClientRect(), paper.current.getBoundingClientRect()));
    // Ponsel Android ikut bergetar sebentar. Peramban menolaknya dengan peringatan bila layarnya belum pernah disentuh.
    if (!("vibrate" in navigator) || !navigator.userActivation.hasBeenActive) return;
    const timer = setTimeout(() => navigator.vibrate(35), HIT_AT_MS);
    return () => clearTimeout(timer);
  }, [isFresh]);
  return (
    <div ref={paper} className="relative w-fit max-w-full">
      <StampMark {...mark} className={`${className} ${isFresh ? "motion-safe:animate-cap" : ""}`} />
      {isFresh && <Splash />}
      {isFresh && jump && createPortal(<StampTool jump={jump} mood={mark.isApproved ? "happy" : "calm"} paper={paper} onAnimationEnd={() => setJump(null)} />, document.body)}
    </div>
  );
}

export const SHEET_HIT = "motion-safe:animate-hentak";

// Garis-garis hentakan di sekeliling capnya, sekejap saat ia mendarat.
const Splash = () => (
  <svg viewBox="0 0 270 124" aria-hidden className="pointer-events-none invisible absolute inset-0 size-full -rotate-8 overflow-visible motion-safe:animate-percik">
    <path d="M-20 20-46 8M-24 62h-30M-20 104l-26 12M30 142l-8 24M100 144l-3 26M170 144l3 26M240 142l8 24M290 104l26 12M294 62h30M290 20l26-12" stroke="#0c2a26" strokeWidth="5" strokeLinecap="round" />
  </svg>
);
