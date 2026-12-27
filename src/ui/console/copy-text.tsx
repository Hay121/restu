"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

const SHOWN_MS = 2_000;

type Props = {
  text: string;
  label: string; // Yang disalin, untuk pembaca layar.
  isIconOnly?: boolean; // Bila teksnya sudah tertulis di sebelahnya.
};

// Teks yang tersalin begitu disentuh, misalnya nomor resi.
export function CopyText({ text, label, isIconOnly = false }: Props) {
  const [isCopied, setCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);

  // Peramban bisa menolak, misalnya di halaman tanpa https. Teksnya tetap terlihat, jadi masih bisa disalin sendiri.
  const copy = () => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {});

  const Icon = isCopied ? Check : Copy;
  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={isIconOnly ? `Salin ${label}` : `Salin ${label} ${text}`}
        className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-m bg-kertas px-3 font-bold tabular-nums shadow-kertas hover:bg-air active:translate-y-px"
      >
        {!isIconOnly && <span className="wrap-anywhere">{text}</span>}
        <Icon size={19} strokeWidth={2.2} className="shrink-0" aria-hidden />
      </button>
      <span role="status" className="sr-only">
        {isCopied && `Sudah disalin: ${label}`}
      </span>
    </>
  );
}
