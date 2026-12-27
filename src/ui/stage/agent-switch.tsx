"use client";

import { Bot, CirclePause, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import type { StageView } from "@/agent/trace/stage";
import { Dialog } from "@/ui/dialog";
import { LEVEL_NAME } from "@/ui/mandate/look";
import { Problem } from "@/ui/problem";
import { useAction, type Act, type Action } from "@/ui/use-action";

type Agent = StageView["agent"];
type PauseProps = { agent: Agent; act: Act; pausing: Action }; // pausing: sebab gagalnya ditampilkan pemanggilnya, selebar layarnya.

// Lencana status agen, yang sekaligus jalan ke Batas Kuasa, dan tombol Jeda (PRD §7.4). Di layar yang lebih sempit jalannya
// ditulis di menunya.
export const AgentSwitch = ({ className, ...props }: PauseProps & { className: string }) => (
  <div className={`flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 lg:gap-x-3 ${className}`}>
    <Link href="/batas-kuasa" title="Atur Batas Kuasa" className="inline-flex min-h-11 items-center gap-2.5">
      <AgentBadge {...props.agent} /> <span className="text-sm font-bold underline decoration-[1.5px] underline-offset-4 max-xl:sr-only">Atur</span> <span className="sr-only">Batas Kuasa</span>
    </Link>
    <PauseButton {...props} />
  </div>
);

export function AgentBadge({ isPaused, level }: Pick<Agent, "isPaused" | "level">) {
  const Icon = isPaused ? CirclePause : Bot;
  return (
    <p className={`flex items-center gap-1.5 rounded-s px-2.5 py-1 text-sm font-bold whitespace-nowrap ${isPaused ? "bg-manual text-kertas" : "bg-kertas text-agen"}`}>
      <Icon size={17} strokeWidth={2} aria-hidden /> <span className="sr-only">Status Restu:</span>
      <span>
        {!isPaused && <span className="max-sm:sr-only">Mode </span>}
        {isPaused ? "Dijeda" : LEVEL_NAME[level]}
      </span>
    </p>
  );
}

// Menjeda langsung berlaku. Yang ditanya ulang hanya menyalakannya lagi. Di ponsel lebar tombolnya tetap, supaya nama toko
// di sampingnya tidak bergeser.
export function PauseButton({ agent: { isPaused, blownBecause }, act, pausing }: PauseProps) {
  const { isSending, problem, setProblem, run } = useAction(); // Untuk menyalakannya lagi, di dalam dialognya.
  const dialog = useRef<HTMLDialogElement>(null);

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
            dialog.current?.showModal();
          }}
          className="tombol tombol-kecil max-sm:min-w-27 max-sm:px-2"
        >
          <Play size={17} strokeWidth={2} aria-hidden className="max-sm:hidden" /> Nyalakan <span className="-ml-1.5 max-sm:sr-only">lagi</span>
        </button>
      ) : (
        <button type="button" aria-disabled={pausing.isSending} onClick={() => pausing.run(() => act("agent/pause"))} className="tombol tombol-polos tombol-kecil max-sm:min-w-27 max-sm:px-2">
          {!pausing.isSending && <Pause size={17} strokeWidth={2} aria-hidden />} {pausing.isSending ? "Menjeda…" : "Jeda"}
        </button>
      )}

      <Dialog ref={dialog} title="Nyalakan Restu lagi?">
        {blownBecause && <p className="mb-2">{blownBecause} Kalau kamu nyalakan, hitungannya mulai lagi dari nol.</p>}
        <p>Pesan yang belum terjawab langsung dikerjakan, sesuai Batas Kuasa. Misi yang sempat terhenti perlu kamu kirim lagi.</p>
        <Problem text={problem} />
        <div className="mt-5 flex flex-wrap gap-x-3 gap-y-2">
          <button type="button" aria-disabled={isSending} onClick={resume} className="tombol grow-2">
            <Play size={19} strokeWidth={2} aria-hidden /> {isSending ? "Menyalakan…" : "Nyalakan"}
          </button>
          <button type="button" onClick={() => dialog.current?.close()} className="tombol tombol-polos grow">
            Batal
          </button>
        </div>
      </Dialog>
    </>
  );
}
