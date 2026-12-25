"use client";

import { RotateCcw } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Problem } from "./problem";
import { useAction } from "./use-action";

const BUTTON = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-m px-4 text-sm font-semibold aria-disabled:cursor-progress aria-disabled:opacity-60";
const PLAIN = `${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

async function askServer(): Promise<string | null> {
  try {
    const response = await fetch("/api/demo/reset", { method: "POST" });
    return response.ok ? null : ((await response.json()) as { error: string }).error;
  } catch {
    return "Belum terkirim. Periksa sambunganmu, lalu coba lagi.";
  }
}

// Mengembalikan toko demo ke isi awalnya, sesudah ditanya ulang. isShared: tokonya dibuka bersama beberapa juri.
// isCompact: di ponsel cukup ikonnya.
export function ResetDemoButton({ isShared = false, isCompact = false }: { isShared?: boolean; isCompact?: boolean }) {
  const { isSending, problem, setProblem, run } = useAction();
  const [isDone, setDone] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const isBusy = isSending || isDone;

  function ask() {
    setProblem(null);
    dialog.current?.showModal();
    cancel.current?.focus(); // Menekan Enter dua kali tidak boleh menghapus apa pun.
  }

  async function reset() {
    if (isDone || !(await run(askServer))) return;
    setDone(true);
    window.location.reload(); // Semua id di halaman ini sudah berganti, termasuk yang diingat panggungnya.
  }

  return (
    <>
      <button type="button" onClick={ask} className={PLAIN}>
        <RotateCcw size={16} strokeWidth={1.75} aria-hidden /> <span className={isCompact ? "max-sm:sr-only" : ""}>Kembalikan ke awal</span>
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} className="m-auto w-96 max-w-[calc(100vw-2.5rem)] rounded-l bg-permukaan p-5 text-tinta shadow-kartu backdrop:bg-tinta/50">
        <h2 id={titleId} className="text-lg font-bold">
          Kembalikan toko ke awal?
        </h2>
        <p className="mt-1">Semua percakapan, pesanan baru, Kartu Restu, Jejak, dan perubahan Batas Kuasa hilang. Yang tersisa isi awal tokonya.</p>
        {isShared && <p className="mt-2">Toko ini dibuka bersama juri lain, jadi isi di layar mereka juga kembali ke awal.</p>}
        <p className="mt-2 text-sm text-tinta-2">Jatah pesan hari ini tidak ikut kembali.</p>
        <Problem text={problem} />
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" aria-disabled={isBusy} onClick={reset} className={`${BUTTON} grow bg-tinta text-kertas`}>
            {isBusy ? "Mengembalikan…" : "Kembalikan ke awal"}
          </button>
          <button ref={cancel} type="button" onClick={() => dialog.current?.close()} className={`${PLAIN} grow`}>
            Batal
          </button>
        </div>
      </dialog>
    </>
  );
}
