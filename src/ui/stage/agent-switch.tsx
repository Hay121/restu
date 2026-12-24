"use client";

import { Bot, CirclePause, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import { Problem } from "@/ui/problem";
import { useAction, type Act } from "@/ui/use-action";

const LEVEL = { pantau: "Mode Pantau", dampingi: "Mode Dampingi", mandat: "Mode Mandat" };
const BUTTON = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-m px-4 text-sm font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";
const PLAIN = `${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

// Kabar selama agen dijeda. blownBecause hanya terisi bila yang menjeda sekring, bukan pemilik.
export function pausedNote({ blownBecause }: StageView["agent"]): string {
  if (blownBecause) return `Sekring putus, jadi Restu berhenti di seluruh toko. ${blownBecause}`;
  return "Restu dijeda. Tidak ada aksi yang berjalan sampai kamu menyalakannya lagi.";
}

type Agent = StageView["agent"];

// Lencana status agen, jalan ke Batas Kuasa, dan tombol Jeda (PRD §7.4).
export const AgentSwitch = ({ agent, act, className }: { agent: Agent; act: Act; className: string }) => (
  <div className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${className}`}>
    <AgentBadge {...agent} />
    {/* Di layar sempit hanya "Atur" yang muat di samping tombol Jeda. */}
    <Link href="/batas-kuasa" className="mr-auto inline-flex min-h-11 min-w-11 items-center gap-1 px-1 text-sm font-semibold underline underline-offset-4">
      Atur <span className="max-lg:sr-only">Batas Kuasa</span>
    </Link>
    <PauseButton agent={agent} act={act} />
  </div>
);

export function AgentBadge({ isPaused, level }: Pick<Agent, "isPaused" | "level">) {
  const Icon = isPaused ? CirclePause : Bot;
  return (
    <p className={`flex items-center gap-1.5 rounded-s px-2.5 py-1 text-sm font-semibold ${isPaused ? "bg-manual-lembut text-manual" : "bg-agen-lembut text-agen"}`}>
      <Icon size={16} strokeWidth={1.75} aria-hidden /> <span className="sr-only">Status Restu:</span> {isPaused ? "Dijeda" : LEVEL[level]}
    </p>
  );
}

// Menjeda langsung berlaku. Yang ditanya ulang hanya menyalakannya lagi. Ditaruh di baris yang boleh turun, karena
// sebab penolakannya memakai satu baris penuh.
export function PauseButton({ agent: { isPaused, blownBecause }, act }: { agent: Agent; act: Act }) {
  const { isSending, problem, setProblem, run } = useAction();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isAsking, setAsking] = useState(false);
  const titleId = useId();

  async function resume() {
    if (await run(() => act("agent/resume"))) dialog.current?.close();
  }

  return (
    <>
      {isPaused ? (
        <button
          type="button"
          onClick={() => {
            setProblem(null);
            setAsking(true);
            dialog.current?.showModal();
          }}
          className={PLAIN}
        >
          <Play size={16} strokeWidth={1.75} aria-hidden /> Nyalakan lagi
        </button>
      ) : (
        <button type="button" aria-disabled={isSending} onClick={() => run(() => act("agent/pause"))} className={PLAIN}>
          <Pause size={16} strokeWidth={1.75} aria-hidden /> {isSending ? "Menjeda…" : "Jeda"}
        </button>
      )}
      <div className="basis-full empty:hidden">{!isAsking && <Problem text={problem} />}</div>

      <dialog ref={dialog} onClose={() => setAsking(false)} aria-labelledby={titleId} className="m-auto w-88 max-w-[calc(100vw-2.5rem)] rounded-l bg-permukaan p-5 text-tinta shadow-kartu backdrop:bg-tinta/50">
        <h2 id={titleId} className="text-lg font-bold">
          Nyalakan Restu lagi?
        </h2>
        {blownBecause && <p className="mt-1">{blownBecause} Kalau kamu nyalakan, hitungannya mulai lagi dari nol.</p>}
        <p className="mt-1">Pesan yang belum terjawab langsung dikerjakan, sesuai Batas Kuasa.</p>
        <Problem text={problem} />
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" aria-disabled={isSending} onClick={resume} className={`${BUTTON} grow bg-tinta text-kertas`}>
            {isSending ? "Menyalakan…" : "Nyalakan"}
          </button>
          <button type="button" onClick={() => dialog.current?.close()} className={`${PLAIN} grow`}>
            Batal
          </button>
        </div>
      </dialog>
    </>
  );
}
