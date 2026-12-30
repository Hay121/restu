"use client";

import { RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { Dialog } from "./dialog";
import { Problem } from "./problem";
import { useAction } from "./use-action";

async function askServer(): Promise<string | null> {
  try {
    const response = await fetch("/api/demo/reset", { method: "POST" });
    return response.ok ? null : ((await response.json()) as { error: string }).error;
  } catch {
    return "Belum terkirim. Periksa sambunganmu, lalu coba lagi.";
  }
}

// Mengembalikan toko demo ke isi awalnya, sesudah ditanya ulang. Dialognya dipasang di luar menu yang memuat tombolnya, jadi
// tetap ada saat menunya tertutup. isShared: tokonya dibuka bersama beberapa juri.
export function useResetDemo(isShared = false) {
  const { isSending, problem, setProblem, run } = useAction();
  const [isDone, setDone] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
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

  const question = (
    <Dialog ref={dialog} title="Kembalikan toko ke awal?">
      <p>Semua percakapan, pesanan baru, Kartu Restu, Jejak, dan perubahan Batas Kuasa hilang. Yang tersisa isi awal tokonya.</p>
      {isShared && <p className="mt-2">Toko ini dibuka bersama juri lain, jadi isi di layar mereka juga kembali ke awal.</p>}
      <p className="mt-2 text-sm text-tinta-2">Jatah pesan hari ini tidak ikut kembali.</p>
      <Problem text={problem} />
      <div className="mt-5 flex flex-wrap gap-x-3 gap-y-2">
        <button type="button" aria-disabled={isBusy} onClick={reset} className="tombol grow">
          {isBusy ? "Mengembalikan…" : "Kembalikan ke awal"}
        </button>
        <button ref={cancel} type="button" onClick={() => dialog.current?.close()} className="tombol tombol-polos grow">
          Batal
        </button>
      </div>
    </Dialog>
  );
  return { ask, question };
}

export function ResetDemoButton({ isShared }: { isShared?: boolean }) {
  const { ask, question } = useResetDemo(isShared);
  return (
    <>
      <button type="button" onClick={ask} className="tombol tombol-polos tombol-kecil">
        <RotateCcw size={17} strokeWidth={2} aria-hidden /> Kembalikan ke awal
      </button>
      {question}
    </>
  );
}
