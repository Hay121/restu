"use client";

import type { StageView } from "@/agent/trace/stage";
import { Problem } from "@/ui/problem";
import { useAction, type Act } from "@/ui/use-action";

type Props = Pick<StageView, "conversation"> & { customerName: string; act: Act };

// Judul sisi pemilik, dan tombol untuk memindahkan percakapan yang dibuka antara Restu dan pemilik.
export function DeskHead({ conversation, customerName, act }: Props) {
  const { isSending, problem, run } = useAction();
  const move = conversation?.isTakenOver
    ? { label: "Kembalikan ke Restu", busy: "Mengembalikan…", path: "release" }
    : { label: "Ambil alih", busy: "Mengambil alih…", path: "takeover" };
  return (
    <div className="shrink-0 max-lg:px-3.5">
      <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-3">
        <h2 className="text-xl leading-tight font-extrabold">Kamu, pemilik toko</h2>
        {conversation && (
          <button type="button" aria-disabled={isSending} onClick={() => run(() => act(`conversations/${conversation.id}/${move.path}`))} className={conversation.isTakenOver ? "tombol tombol-polos tombol-kecil ml-auto" : "ml-auto min-h-11 cursor-pointer text-sm font-bold underline decoration-[1.5px] underline-offset-4"}>
            {isSending ? move.busy : move.label}
            {!conversation.isTakenOver && !isSending && <span className="sr-only"> percakapan {customerName}</span>}
          </button>
        )}
      </div>
      <Problem text={problem} />
    </div>
  );
}
