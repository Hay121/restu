"use client";

import { useEffect, useRef, useState } from "react";

const MIN_MS = 1_500; // Kalimat yang lebih cepat berganti tidak sempat terbaca.

// Teks penjelas Mode Presentasi, sebagai ganti suara di video demo. Bila beberapa langkah lewat sangat cepat, yang tampil
// berikutnya yang terbaru, jadi teksnya tidak tertinggal dari layarnya.
export function CaptionBar({ text }: { text: string }) {
  const [shown, setShown] = useState(text);
  const since = useRef(0);
  useEffect(() => {
    if (text === shown) return;
    const show = () => {
      since.current = Date.now();
      setShown(text);
    };
    const timer = setTimeout(show, Math.max(0, since.current + MIN_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [text, shown]);
  return <p className="rounded-m bg-tinta px-4 py-3 font-semibold text-balance text-kertas lg:px-5 lg:text-xl">{shown}</p>;
}
