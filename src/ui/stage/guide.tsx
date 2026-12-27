"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import type { GuideStep } from "@/domain/demo/scenarios";
import { Unbroken } from "@/ui/unbroken";
import { GuideList } from "./guide-list";
import { calledAs } from "./speech";
import type { GuideOffer, Obstacle, Phase } from "./use-guide";

type Props = {
  steps: GuideStep[];
  done: number[];
  offer: GuideOffer;
  isPresenting?: boolean;
  isShared?: boolean;
  obstacle?: Obstacle | null; // Yang harus dibereskan dulu sebelum langkahnya bisa jalan.
  live?: string | null; // Yang sedang dikerjakan Restu. Untuk layar sempit, karena Jejaknya sedang tidak terlihat.
  ownerName?: string; // Wajah untuk langkah yang dikerjakan sebagai pemilik.
};

const LINK = "font-bold underline decoration-[1.5px] underline-offset-4";

// Panduan tiga menit (PRD §7.9) sebagai karcis: hitungannya di sobekannya, lalu satu langkah saja, yaitu yang dipilih
// pengunjung atau yang berikutnya. Semua langkahnya ada di daftar periksa. Sobekannya pindah ke atas saat hurufnya dibesarkan.
export function Guide({ steps, done, offer: { step, isPicked, justDone, phase, pick }, isPresenting = false, isShared = false, obstacle = null, live = null, ownerName = "" }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const count = steps.filter(({ number }) => done.includes(number)).length;
  const progress = `${count} dari ${steps.length} langkah selesai`;
  const isRunning = phase === "arriving" || phase === "working" || phase === "waiting";
  const first = isPicked && !isRunning ? steps.find(({ number }) => number === obstacle?.first) : undefined;
  const offered = first ?? (!isPicked || phase === "idle" ? step : undefined);

  return (
    <section aria-label="Panduan tiga menit" className="@container flex min-h-16 min-w-0 flex-wrap items-stretch bg-kertas shadow-kertas max-lg:order-last max-lg:basis-full lg:min-h-[4.125rem] lg:flex-1">
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="relative flex shrink-0 cursor-pointer items-center gap-x-2.5 border-r-2 border-dashed border-meja px-3.5 font-extrabold -outline-offset-3 before:absolute before:-top-1.5 before:-right-[7px] before:size-3 before:rounded-full before:bg-meja after:absolute after:-right-[7px] after:-bottom-1.5 after:size-3 after:rounded-full after:bg-meja hover:bg-air max-sm:flex-col max-sm:justify-center max-sm:px-2.5 max-sm:leading-tight lg:px-4 @max-2xs:basis-full @max-2xs:border-r-0 @max-2xs:border-b-2 @max-2xs:py-2 @max-2xs:before:hidden @max-2xs:after:hidden"
      >
        <span className="flex items-center gap-0.5 max-sm:text-[0.8125rem]">
          Panduan <ChevronDown size={17} strokeWidth={2.6} className="max-sm:hidden" aria-hidden />
        </span>{" "}
        <span aria-hidden className="flex items-center tabular-nums">
          {count}/{steps.length}
          <span className="max-sm:hidden">&nbsp;selesai</span>
          <ChevronDown size={17} strokeWidth={2.6} className="sm:hidden" />
        </span>
        <span className="sr-only">{progress}</span>
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-2 py-2 pr-2.5 pl-3.5 lg:gap-3 lg:pl-4 @max-2xs:flex-wrap">
        <div className="min-w-0 flex-1 @max-2xs:basis-full">
          {/* Di ponsel tempatnya selalu dua baris, supaya layar di bawahnya tidak naik turun tiap kalimatnya berganti. */}
          <p aria-live="polite" className="flex flex-col justify-center text-sm leading-snug max-sm:min-h-[2.75em]">
            {step && !isPicked ? (
              <span>
                <strong className="font-extrabold max-sm:block">
                  {justDone && (
                    <span aria-hidden className="mr-1.5 inline-grid size-4.5 -translate-y-px place-items-center rounded-full bg-tinta align-middle text-kertas motion-safe:animate-pesan">
                      <Check size={12} strokeWidth={3.5} />
                    </span>
                  )}
                  {justDone ? `Langkah ${justDone} selesai.` : count === 0 ? "Mulai di sini:" : "Berikutnya:"}
                </strong>{" "}
                {justDone && <span className="max-sm:sr-only">Berikutnya: </span>}
                {step.number}. {step.title}. {!justDone && <span className={isPresenting ? "max-lg:sr-only" : "max-sm:hidden"}>{sentencesIn(step.hint)[0]}</span>}
              </span>
            ) : step ? (
              <span>
                <strong className={`font-extrabold ${isPresenting ? "" : "max-sm:hidden"}`}>
                  {step.number}. {step.title}.
                </strong>{" "}
                <span className={isPresenting ? "max-lg:sr-only" : ""}>
                  {phase === "working" && live && !step.soon ? (
                    <>
                      <span className="max-lg:sr-only">{step.busy}</span>
                      <span aria-hidden className="line-clamp-2 lg:hidden">
                        <Unbroken text={live} />
                      </span>
                    </>
                  ) : !isRunning && obstacle ? (
                    <>
                      {obstacle.text}
                      {first && <span className="max-sm:sr-only"> Kerjakan langkah {first.number} dulu.</span>}
                    </>
                  ) : (
                    sentenceOf(step, phase)
                  )}
                </span>
              </span>
            ) : isShared ? (
              <span>
                Semua langkah pernah dicoba di toko bersama ini. Ulangi dari Panduan, atau{" "}
                <a href="#isi-toko" className={LINK}>
                  kembalikan ke awal
                </a>
                .
              </span>
            ) : (
              <span>
                <strong className="font-extrabold">Semua langkah selesai!</strong> Sekarang coba akali Restu sendiri.
              </span>
            )}
          </p>
          <span aria-hidden className="mt-1.5 flex max-w-96 gap-1">
            {steps.map(({ number }) => (
              <span key={number} className={`flex-1 rounded-full ${number === step?.number ? "-my-[2px] h-[9px]" : "h-[5px]"} ${number === justDone ? "motion-safe:animate-pesan" : ""} ${done.includes(number) ? "bg-tinta" : number === step?.number ? "bg-meja" : "bg-garis"}`} />
            ))}
          </span>
        </div>
        {!step && !isShared && (
          <Link href="/uji-batas" className="tombol tombol-kecil shrink-0">
            <span className="sr-only">Buka</span> Uji Batas
          </Link>
        )}
        {offered && (
          <button type="button" onClick={() => pick(offered)} className="tombol tombol-kecil shrink-0">
            {/* Di ponsel cukup "Langkah 1", supaya sebabnya di sebelah kirinya tetap dua baris. */}
            <span>
              <span className={first ? "max-sm:sr-only" : ""}>{isPicked && !first ? "Coba lagi" : "Coba"}</span>{" "}
              <span className={first ? "inline-block max-sm:first-letter:uppercase" : "sr-only"}>langkah {offered.number}</span>
            </span>
          </button>
        )}
      </div>
      <GuideList ref={dialog} steps={steps} done={done} progress={progress} ownerName={ownerName} isPresenting={isPresenting}
        onPick={(next) => {
          dialog.current?.close();
          pick(next);
        }}
      />
    </section>
  );
}

const sentencesIn = (text: string) => text.split(/(?<=\.) /);

// Begitu teksnya terisi, tinggal tombol yang harus ditekan. Lalu yang sedang dikerjakan Restu, atau yang harus diputuskan.
function sentenceOf({ hint, busy, soon, asks, customer, text }: GuideStep, phase: Phase | null): string {
  if (phase === "idle") return "Langkah ini belum selesai.";
  if (phase === "arriving") return soon ?? "Pesannya sudah masuk. Restu mulai beberapa detik lagi.";
  if (phase === "working") return busy;
  if (phase === "waiting") return asks ?? "Restu menunggu keputusanmu di Meja pemilik.";
  const [first = hint] = sentencesIn(hint);
  if (phase !== "ready" || !text || first.startsWith("Kirim")) return first;
  return customer ? `Kirim teksnya sebagai ${calledAs(customer)}.` : "Tekan “Kirim perintah”.";
}
