"use client";

import { useState, type ReactNode } from "react";
import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { greetingOf } from "./greeting-text";

type Props = {
  ownerName: string;
  pendingIds: string[]; // Kartu yang menunggu.
  decidedIds: string[]; // Kartu yang terakhir diputuskan pemilik.
  awaiting: number; // Pelanggan yang menunggu pemilik sendiri.
  isPaused: boolean;
  children?: ReactNode; // Yang juga perlu ia tahu, dalam satu kalimat.
};

// Sapaan Restu di atas Beranda, sekaligus judul halamannya: ada yang perlu diputuskan atau tidak.
// @max-xs: di ponsel dengan huruf 200%, tempatnya hanya cukup untuk kalimatnya.
export function Greeting({ pendingIds, decidedIds, children, ...state }: Props) {
  // Terima kasihnya untuk yang diputuskan selagi halamannya terbuka, di sini atau lewat Telegram. Berhenti begitu ada
  // permintaan baru.
  const [earlier, setEarlier] = useState({ pendingIds, decidedIds });
  const isAskedAgain = pendingIds.some((id) => !earlier.pendingIds.includes(id));
  if (isAskedAgain) setEarlier({ pendingIds, decidedIds });
  const hasDecided = !isAskedAgain && decidedIds.some((id) => !earlier.decidedIds.includes(id));
  const { mood, text } = greetingOf({ ...state, pending: pendingIds.length, hasDecided });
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
