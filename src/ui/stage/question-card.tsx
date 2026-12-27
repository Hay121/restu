"use client";

import { useId, type SubmitEvent } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import { CardFrame, readerOf, type CardProps } from "./card-frame";
import { Reason } from "./card-parts";
import { QuickText } from "./quick-text";
import { useAction } from "@/ui/use-action";
import { forgetDraft, useDraft } from "@/ui/use-draft";

// Pertanyaan dari agen. Yang ditunggu jawabannya, jadi tidak ada yang disetujui atau ditolak.
export function QuestionCard({ onDecide, ...frame }: CardProps) {
  const { id, card, newMessages, reason } = frame.approval;
  const { isSending, problem, setProblem, run } = useAction();
  const [answer, setAnswer] = useDraft(id);
  const formId = useId(); // Tombol kirimnya menempel di dasar kartu, di luar formulirnya.

  // Kartunya selesai, jadi ketikannya tidak diperlukan lagi.
  async function decide(decision: OwnerDecision) {
    if (await run(() => onDecide(decision))) forgetDraft(id);
  }

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!answer.trim()) return setProblem("Tulis jawabanmu dulu, atau tekan Lewati.");
    void decide({ kind: "approve", value: answer, messagesSeen: newMessages.length });
  }

  const actions = (
    <div className="flex flex-wrap gap-x-3 gap-y-2">
      <button form={formId} aria-disabled={isSending} className="tombol min-h-14 grow-5 px-4 text-lg">
        {isSending ? "Menyimpan jawabanmu…" : card.button}
      </button>
      <button type="button" onClick={() => decide({ kind: "reject" })} className="tombol tombol-polos min-h-14 grow px-4">
        Lewati
      </button>
    </div>
  );

  return (
    <CardFrame {...frame} badge="Perlu jawaban" problem={problem} actions={actions}>
      <Reason title="Alasan Restu" text={reason} />
      <form id={formId} onSubmit={handleSubmit} className="mt-4">
        <QuickText
          label="Jawabanmu"
          hint={`${readerOf(frame.approval)} Harga tetap dari katalog.`}
          options={card.form?.field === "answer" ? card.form.options : []}
          maxLength={500}
          value={answer}
          onChange={(text) => {
            setAnswer(text);
            setProblem(null);
          }}
        />
      </form>
    </CardFrame>
  );
}
