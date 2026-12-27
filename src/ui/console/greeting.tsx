"use client";

import { useState, type ReactNode } from "react";
import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { greetingOf } from "./greeting-text";

type Props = {
  ownerName: string;
  pending: number;
  decidedIds: string[]; // Kartu yang terakhir diputuskan pemilik.
  isPaused: boolean;
  children?: ReactNode; // Yang juga perlu ia tahu, dalam satu kalimat.
};

// Sapaan Restu di atas Beranda, sekaligus judul halamannya: ada yang perlu diputuskan atau tidak.
// @max-xs: di ponsel dengan huruf 200%, tempatnya hanya cukup untuk kalimatnya.
export function Greeting({ decidedIds, children, ...state }: Props) {
  const [earlier] = useState(decidedIds);
  const hasDecided = decidedIds.some((id) => !earlier.includes(id)); // Selagi halamannya terbuka, di sini atau lewat Telegram.
  const { mood, text } = greetingOf({ ...state, hasDecided });
  return (
    <div className="flex items-end gap-4 sm:gap-6">
      <Restu mood={mood} className="h-22 shrink-0 sm:h-28 @max-xs:hidden" />
      <Bubble className="mb-1.5 min-w-0 px-4 py-2.5 sm:px-6 sm:py-3.5">
        <h1 className="text-lg leading-snug font-extrabold tracking-[-0.03em] sm:text-2xl">{text}</h1>
        {children && <div className="mt-0.5 text-sm sm:text-base">{children}</div>}
      </Bubble>
    </div>
  );
}
