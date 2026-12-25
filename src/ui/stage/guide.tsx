"use client";

import { Check, ListChecks, X } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { GuideStep } from "@/domain/demo/scenarios";

const BUTTON = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-m px-4 py-1.5 text-sm font-semibold";
const PLAIN = `${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

type Props = { steps: GuideStep[]; done: number[]; onPick: (step: GuideStep) => void; isPresenting?: boolean; isShared?: boolean };

// Panduan tiga menit (PRD §7.9). Di bilahnya cukup satu langkah, yaitu yang dipilih pengunjung atau yang berikutnya, supaya
// ketiga panelnya kebagian tempat. Semua langkahnya ada di daftar periksa.
export function Guide({ steps, done, onPick, isPresenting = false, isShared = false }: Props) {
  const [chosen, setChosen] = useState<{ number: number; wasDone: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const undone = steps.filter(({ number }) => !done.includes(number));
  // Langkah yang memang sudah tercentang saat dipilih tetap ditawarkan sampai yang lain dipilih: ia sedang dicoba lagi.
  const isOffered = chosen !== null && (chosen.wasDone || !done.includes(chosen.number));
  const step = (isOffered && steps.find(({ number }) => number === chosen.number)) || undone[0];
  const total = steps.length;
  const progress = total - undone.length;

  function pick(next: GuideStep) {
    dialog.current?.close();
    setChosen({ number: next.number, wasDone: done.includes(next.number) });
    onPick(next);
  }

  return (
    <section aria-label="Panduan tiga menit" className="flex min-w-0 grow basis-md flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-wrap gap-2 max-sm:w-full">
        {step && (
          <button type="button" onClick={() => pick(step)} className={`${BUTTON} min-w-0 bg-tinta text-left text-kertas max-sm:grow max-sm:basis-28`}>
            {step.number}. {step.title}
          </button>
        )}
        <button type="button" onClick={() => dialog.current?.showModal()} className={`${PLAIN} shrink-0`}>
          <ListChecks size={16} strokeWidth={1.75} aria-hidden /> Panduan{" "}
          <span aria-hidden className="tabular-nums">
            {progress}/{total}
          </span>
          <span className="sr-only">
            {progress} dari {total} langkah selesai
          </span>
        </button>
      </div>
      {/* Di Mode Presentasi cukup satu kalimat penjelas di layar. */}
      <p aria-live="polite" className={isPresenting ? "sr-only" : "min-w-0 grow basis-64 text-sm"}>
        {step ? (
          step.hint
        ) : isShared ? (
          "Semua langkah sudah pernah dicoba di toko bersama ini. Pilih lagi dari Panduan, atau kembalikan ke awal bila tidak ada juri lain yang sedang memakainya."
        ) : (
          <>
            Semua langkah sudah kamu coba. Catatan lengkapnya ada di{" "}
            <Link href="/audit" className="font-semibold underline underline-offset-4">
              Audit
            </Link>
            .
          </>
        )}
      </p>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="@container m-auto max-h-[calc(100dvh-2.5rem)] w-2xl max-w-[calc(100vw-2.5rem)] overflow-y-auto rounded-l bg-permukaan wrap-break-word text-tinta shadow-kartu backdrop:bg-tinta/50"
      >
        {/* Tetap terlihat selama daftarnya digulung, karena ponsel tidak punya tombol Escape. */}
        <div className="sticky top-0 flex items-start justify-between gap-3 bg-permukaan p-5 pb-2 @max-3xs:px-2">
          <div>
            <h2 id={titleId} className="text-lg font-bold">
              Panduan tiga menit
            </h2>
            <p className="text-sm text-tinta-2">
              {progress} dari {total} langkah selesai. Langkah 3 melanjutkan langkah 1, selebihnya bebas.
            </p>
          </div>
          <button type="button" onClick={() => dialog.current?.close()} className="-mt-2 -mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-m hover:bg-manual-lembut">
            <X size={20} strokeWidth={1.75} aria-hidden /> <span className="sr-only">Tutup panduan</span>
          </button>
        </div>
        <ol className="divide-y divide-garis px-5 @max-3xs:px-2">
          {steps.map((item) => (
            <Row key={item.number} step={item} isDone={done.includes(item.number)} onPick={() => pick(item)} />
          ))}
        </ol>
        <p className="border-t border-garis px-5 pt-2 pb-5 text-sm text-tinta-2 @max-3xs:px-2">
          Mode Presentasi menampilkan satu kalimat besar tentang yang sedang terjadi, untuk video atau layar proyektor.{" "}
          <Link href={isPresenting ? "/demo" : "/demo?presentasi=1"} replace scroll={false} onClick={() => dialog.current?.close()} className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">
            {isPresenting ? "Matikan" : "Nyalakan"} Mode Presentasi
          </Link>
        </p>
      </dialog>
    </section>
  );
}

function Row({ step: { number, title, hint, text, customer }, isDone, onPick }: { step: GuideStep; isDone: boolean; onPick: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <span aria-hidden className={`grid size-7 shrink-0 place-items-center self-start rounded-full border border-garis-kuat text-sm font-semibold ${isDone ? "bg-tinta text-kertas" : ""}`}>
        {isDone ? <Check size={16} strokeWidth={2.5} /> : number}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="font-semibold">
          {title} {isDone && <span className="sr-only">sudah selesai</span>}
        </h3>
        <p className="text-sm text-tinta-2">{hint}</p>
      </div>
      <button type="button" onClick={onPick} className={`${PLAIN} max-sm:ml-10 @max-3xs:ml-0 @max-3xs:px-2`}>
        {!text ? "Buka pesanannya" : customer ? "Isi teksnya" : "Isi perintahnya"} <span className="sr-only">untuk langkah {number}</span>
      </button>
    </li>
  );
}
