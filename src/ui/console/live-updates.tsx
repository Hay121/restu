"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRefresh } from "./use-refresh";

const RETRY_MS = 2_000;
// Sesudah sepuluh menit tanpa kabar, layar bertanya semenit sekali saja supaya tab yang ditinggal tidak boros.
const QUIET_AFTER_MS = 10 * 60_000;
const SLOW_CHECK_MS = 60_000;

type Answer = { mark: string; askAgainMs: number } | "terputus" | "berakhir";

// Menjaga isi konsol tetap sama dengan server: bertanya apakah ada yang berubah, lalu meminta Next.js memuat ulang
// halamannya. Isian yang sedang diketik ada di state peramban, jadi tidak ikut terhapus; kalau pemuatannya gagal, useDraft
// yang mengembalikannya. mark: penanda isi yang sedang tampil.
export function LiveUpdates({ mark }: { mark: string }) {
  const refresh = useRefresh();
  const pathname = usePathname();
  const isVisible = useSyncExternalStore(onVisibilityChange, () => !document.hidden, () => true);
  const [isOffline, setOffline] = useState(false);
  const shown = useRef(mark);
  useEffect(() => {
    shown.current = mark;
  }, [mark]);

  // Mulai lagi dari awal tiap kali tabnya kembali terlihat atau halamannya berganti. Tab yang tersembunyi tidak bertanya.
  useEffect(() => {
    if (!isVisible) return;
    const controller = new AbortController();
    const { signal } = controller;
    let lastNewsAt = Date.now();
    const follow = async () => {
      while (!signal.aborted) {
        const answer = await ask(shown.current, signal);
        if (signal.aborted) return;
        setOffline(answer === "terputus");
        if (answer === "terputus") {
          await pause(RETRY_MS, signal);
          continue;
        }
        if (answer === "berakhir") return void refresh(); // Kerangkanya yang menampilkan halaman toko berakhir.
        if (answer.mark !== shown.current) {
          lastNewsAt = Date.now();
          await refresh();
        }
        await pause(Date.now() - lastNewsAt > QUIET_AFTER_MS ? SLOW_CHECK_MS : answer.askAgainMs, signal);
      }
    };
    void follow();
    return () => controller.abort();
  }, [isVisible, pathname, refresh]);

  return (
    isOffline && (
      <p role="alert" className="bg-tolak-lembut px-5 py-2 text-sm font-semibold text-tolak">
        Sambungan terputus. Mencoba lagi…
      </p>
    )
  );
}

function onVisibilityChange(notify: () => void) {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
}

async function ask(mark: string, signal: AbortSignal): Promise<Answer> {
  try {
    const response = await fetch(`/api/sync/console?after=${encodeURIComponent(mark)}`, { signal });
    if (response.ok) return await response.json();
    return response.status === 401 ? "berakhir" : "terputus";
  } catch {
    return "terputus";
  }
}

// Menunggu, tetapi langsung selesai bila layarnya sudah tidak perlu bertanya.
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
