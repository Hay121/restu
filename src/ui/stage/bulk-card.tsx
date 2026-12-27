"use client";

import { Stamp } from "lucide-react";
import { useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalForm, BulkMessage, Recipient } from "@/db/schema";
import { formatField } from "@/lib/money";
import { Avatar } from "@/ui/avatar";
import { useAction } from "@/ui/use-action";
import { forgetDraft, useDraft } from "@/ui/use-draft";
import { CardFrame, Reason, readerOf, type CardProps } from "./card-frame";
import { RejectForm } from "./reject-form";

type MessagesForm = Extract<ApprovalForm, { field: "messages" }>;
type Item = BulkMessage & { isDropped: boolean };
type Changes = Record<string, Partial<Item>>; // Kuncinya kode pesanan.

// Restu berkelompok (PRD §5.6): satu kartu untuk banyak pesan. Tiap pesan bisa disunting atau dibuang sebelum disetujui.
export function BulkCard({ form, onDecide, ...frame }: CardProps & { form: MessagesForm }) {
  const { id, card, reason, policyReason, newMessages, canSaveNote } = frame.approval;
  const { isSending, problem, setProblem, run } = useAction();
  // Yang diubah pemilik disimpan seperti ketikan lain, supaya tidak hilang bila layarnya termuat ulang.
  const changesKey = `${id}-pesan`;
  const [saved, save] = useDraft(changesKey);
  const changes: Changes = saved ? JSON.parse(saved) : {};
  const items: Item[] = form.value.map((message) => ({ ...message, isDropped: false, ...changes[message.order_code] }));
  const [isRejecting, setRejecting] = useState(false);
  const [hasTurnedBack, setTurnedBack] = useState(false);
  const kept = items.filter(({ isDropped }) => !isDropped);

  function change(code: string, next: Partial<Item>) {
    save(JSON.stringify({ ...changes, [code]: { ...changes[code], ...next } }));
    setProblem(null);
  }

  async function decide(decision: OwnerDecision) {
    if (await run(() => onDecide(decision))) [id, changesKey].forEach(forgetDraft);
  }

  function approve() {
    if (kept.length === 0) return setProblem("Tidak ada yang akan dikirimi. Kembalikan satu penerima, atau tolak kartunya.");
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
      <button type="button" autoFocus={hasTurnedBack} onClick={() => setRejecting(true)} className="tombol tombol-polos min-h-14 grow">
        Tolak semuanya
      </button>
    </div>
  );

  return (
    <CardFrame {...frame} badge="Perlu restu" problem={problem} actions={actions}>
      <ul className="mt-3 grid border-t-[1.5px] border-garis">
        {items.map((item) => {
          const recipient = recipientOf(form, item);
          return recipient && <MessageItem key={item.order_code} item={item} recipient={recipient} onChange={(next) => change(item.order_code, next)} />;
        })}
      </ul>
      <Reason title="Alasan Restu" text={reason} />
      <Reason title="Kenapa ditanyakan" text={policyReason} />
    </CardFrame>
  );
}

const recipientOf = ({ recipients }: MessagesForm, { order_code: code }: BulkMessage) => recipients.find(({ orderCode }) => orderCode === code);

type ItemProps = { item: Item; recipient: Recipient; onChange: (next: Partial<Item>) => void };

function MessageItem({ item, recipient: { customerName, orderCode, about, lastContact }, onChange }: ItemProps) {
  const [isEditing, setEditing] = useState(false);
  // Tombol yang ditekan hilang, jadi fokusnya pindah ke yang menggantikannya. Tidak saat suntingan lama dimuat lagi.
  const [isPressed, setPressed] = useState(false);

  function drop(isDropped: boolean) {
    setPressed(true);
    onChange({ isDropped });
  }

  if (item.isDropped) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-x-3 border-b-[1.5px] border-garis py-1.5 text-sm">
        <span className="text-tinta-2">{customerName} tidak dikirimi.</span>
        <button type="button" autoFocus={isPressed} onClick={() => drop(false)} className={SMALL_BUTTON}>
          Kirimi lagi
        </button>
      </li>
    );
  }
  return (
    <li className="border-b-[1.5px] border-garis pt-3">
      <div className="flex items-center gap-3">
        <Avatar name={customerName} />
        <div className="min-w-0">
          <h4 className="leading-snug font-bold">{customerName}</h4>
          <p className="text-sm text-tinta-2">{about}</p>
          {lastContact && <p className="text-sm font-semibold text-tunggu">{lastContact}</p>}
        </div>
      </div>
      {isEditing ? (
        <textarea
          aria-label={`Pesan untuk ${customerName}`}
          autoFocus
          rows={5}
          maxLength={600}
          value={item.text}
          onChange={(event) => onChange({ text: event.target.value })}
          className="isian mt-2.5 block w-full scroll-mb-44 resize-none text-sm"
        />
      ) : (
        <p className="mt-2.5 rounded-m rounded-tl-none bg-air px-3 py-2 text-sm wrap-anywhere whitespace-pre-line">{item.text}</p>
      )}
      {item.payment_link && <p className="mt-1 text-sm text-tinta-2">Tautan bayar {orderCode} ditempelkan di akhir pesan.</p>}
      <div className="flex flex-wrap gap-x-4">
        <button type="button" aria-label={`${isEditing ? "Selesai menyunting" : "Sunting"} pesan untuk ${customerName}`} onClick={() => setEditing(!isEditing)} className={SMALL_BUTTON}>
          {isEditing ? "Selesai menyunting" : "Sunting"}
        </button>
        <button type="button" autoFocus={isPressed} aria-label={`Jangan kirim ke ${customerName}`} onClick={() => drop(true)} className={SMALL_BUTTON}>
          Jangan kirim
        </button>
      </div>
    </li>
  );
}

// scroll-mb: yang difokus lewat Tab tidak bersembunyi di balik tombol yang menempel di dasar kartu.
const SMALL_BUTTON = "min-h-11 scroll-mb-44 cursor-pointer text-sm font-bold underline decoration-[1.5px] underline-offset-4";
