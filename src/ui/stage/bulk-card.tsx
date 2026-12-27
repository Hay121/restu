"use client";

import { Stamp } from "lucide-react";
import { useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalForm, BulkMessage } from "@/db/schema";
import { formatField } from "@/lib/money";
import { useAction } from "@/ui/use-action";
import { forgetDraft, useDraft } from "@/ui/use-draft";
import { MessageItem, type BulkItem } from "./bulk-message";
import { CardFrame, readerOf, type CardProps } from "./card-frame";
import { RejectForm } from "./reject-form";

type MessagesForm = Extract<ApprovalForm, { field: "messages" }>;
type Changes = Record<string, Partial<BulkItem>>; // Kuncinya kode pesanan.

// Restu berkelompok (PRD §5.6): satu kartu untuk banyak pesan. Tiap pesan bisa disunting atau dibuang sebelum disetujui.
export function BulkCard({ form, onDecide, ...frame }: CardProps & { form: MessagesForm }) {
  const { id, card, newMessages, canSaveNote } = frame.approval;
  const { isSending, problem, setProblem, run } = useAction();
  // Yang diubah pemilik disimpan seperti ketikan lain, supaya tidak hilang bila layarnya termuat ulang.
  const changesKey = `${id}-pesan`;
  const [saved, save] = useDraft(changesKey);
  const changes: Changes = saved ? JSON.parse(saved) : {};
  const items: BulkItem[] = form.value.map((message) => ({ ...message, isDropped: false, ...changes[message.order_code] }));
  const [isRejecting, setRejecting] = useState(false);
  const [hasTurnedBack, setTurnedBack] = useState(false);
  const kept = items.filter(({ isDropped }) => !isDropped);

  function change(code: string, next: Partial<BulkItem>) {
    save(JSON.stringify({ ...changes, [code]: { ...changes[code], ...next } }));
    setProblem(null);
  }

  async function decide(decision: OwnerDecision) {
    if (await run(() => onDecide(decision))) [id, changesKey].forEach(forgetDraft);
  }

  function reject() {
    setRejecting(true);
    setProblem(null); // Sebab tadi tentang persetujuannya.
  }

  function approve() {
    if (kept.length === 0) return setProblem("Semua penerimanya sudah kamu keluarkan. Tekan Tetap kirim di salah satunya, atau Tolak semuanya.");
    const empty = kept.find(({ text }) => !text.trim());
    if (empty) return setProblem(`Pesan untuk ${recipientOf(form, empty)?.customerName} masih kosong. Tulis isinya, atau pilih Jangan kirim.`);
    const value = kept.map(({ order_code, text, payment_link }) => ({ order_code, text: text.trim(), payment_link }));
    void decide({ kind: "approve", value, messagesSeen: newMessages.length });
  }

  const actions = isRejecting ? (
    <RejectForm
      isAboutPrice={false}
      canSaveNote={canSaveNote}
      reader={readerOf(frame.approval)}
      isSending={isSending}
      draftKey={id}
      onReject={(given) => decide({ kind: "reject", ...given })}
      onCancel={() => {
        setRejecting(false);
        setTurnedBack(true);
      }}
    />
  ) : (
    <div className="flex flex-wrap gap-x-3 gap-y-2">
      <button type="button" aria-disabled={isSending} onClick={approve} className="tombol tombol-setuju min-h-14 grow-5 px-4 text-lg">
        <Stamp size={22} strokeWidth={2} className={isSending ? "motion-safe:animate-bounce" : ""} aria-hidden />
        {isSending ? "Menyimpan keputusanmu…" : `${card.button} ${formatField(form.field, kept)}`}
      </button>
      {/* Fokus kembali ke sini hanya sesudah penolakannya diurungkan, bukan saat kartunya baru muncul. */}
      <button type="button" autoFocus={hasTurnedBack} onClick={reject} className="tombol tombol-polos min-h-14 grow">
        Tolak semuanya
      </button>
    </div>
  );

  return (
    <CardFrame {...frame} badge="Perlu restu" problem={problem} actions={actions}>
      <ul className="mt-3 grid grid-cols-1 border-t-[1.5px] border-garis">
        {items.map((item) => {
          const recipient = recipientOf(form, item);
          return recipient && <MessageItem key={item.order_code} item={item} recipient={recipient} isFolded={frame.isLoose} onChange={(next) => change(item.order_code, next)} />;
        })}
      </ul>
    </CardFrame>
  );
}

const recipientOf = ({ recipients }: MessagesForm, { order_code: code }: BulkMessage) => recipients.find(({ orderCode }) => orderCode === code);
