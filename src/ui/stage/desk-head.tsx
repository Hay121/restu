"use client";

import type { StageView } from "@/agent/trace/stage";
import { Problem } from "@/ui/problem";
import { useAction, type Act } from "@/ui/use-action";

type Props = { stage: StageView; customerName: string; isLoading: boolean; act: Act };

// Siapa yang sedang memegang percakapan yang dibuka, dan tombol untuk memindahkannya.
export function DeskHead({ stage, customerName, isLoading, act }: Props) {
  const { isSending, problem, run } = useAction();
  const { conversation } = stage;
  const move = conversation?.isTakenOver
    ? { label: "Kembalikan ke Restu", busy: "Mengembalikan…", path: "release" }
    : { label: "Ambil alih", busy: "Mengambil alih…", path: "takeover" };
  return (
    <div className="border-b border-garis px-4 py-2 @max-3xs:px-2">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 className="text-lg leading-tight font-bold">Meja pemilik</h2>
        {conversation && (
          <button
            type="button"
            aria-disabled={isSending}
            onClick={() => run(() => act(`conversations/${conversation.id}/${move.path}`))}
            className="min-h-11 cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-4 text-sm font-semibold hover:bg-manual-lembut aria-disabled:cursor-default aria-disabled:opacity-60"
          >
            {isSending ? move.busy : move.label}
          </button>
        )}
      </div>
      {/* Di baris sendiri, jadi tinggi kepalanya tetap walau keadaannya berganti. */}
      <p className="text-sm text-tinta-2">
        {customerName}
        {!isLoading && `: ${holderOf(stage)}`}
      </p>
      <Problem text={problem} />
    </div>
  );
}

function holderOf({ agent, conversation, activity }: StageView): string {
  if (!conversation) return "belum pernah menulis";
  if (activity === "stopping") return "Restu sedang berhenti";
  if (conversation.isTakenOver) return "kamu yang melayani";
  if (agent.isPaused) return "Restu dijeda";
  if (conversation.isBlocked && activity === "idle") return "kamu blokir, jadi Restu tidak membalas";
  return { working: "Restu sedang bekerja", waiting: "menunggu keputusanmu", stuck: "belum selesai", idle: "ditangani Restu" }[activity];
}
