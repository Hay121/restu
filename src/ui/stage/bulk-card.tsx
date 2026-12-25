"use client";

import { useState } from "react";
import type { ApprovalForm, BulkMessage, Recipient } from "@/db/schema";
import { formatField } from "@/lib/money";
import { useAction } from "@/ui/use-action";
import { CardFrame, MAIN_BUTTON, PLAIN_BUTTON, Reason, readerOf, type CardProps } from "./card-frame";
import { RejectForm } from "./reject-form";

type MessagesForm = Extract<ApprovalForm, { field: "messages" }>;
type Item = BulkMessage & { isDropped: boolean };

// Restu berkelompok (PRD §5.6): satu kartu untuk banyak pesan. Tiap pesan bisa disunting atau dibuang sebelum disetujui.
export function BulkCard({ form, onDecide, ...frame }: CardProps & { form: MessagesForm }) {
  const { card, reason, policyReason, newMessages } = frame.approval;
  const { isSending, problem, setProblem, run } = useAction();
  const [items, setItems] = useState<Item[]>(() => form.value.map((message) => ({ ...message, isDropped: false })));
  const [isRejecting, setRejecting] = useState(false);
  const [hasTurnedBack, setTurnedBack] = useState(false);
  const kept = items.filter(({ isDropped }) => !isDropped);

  function change(code: string, next: Partial<Item>) {
    setItems((current) => current.map((item) => (item.order_code === code ? { ...item, ...next } : item)));
    setProblem(null);
  }

  function approve() {
    if (kept.length === 0) return setProblem("Tidak ada yang akan dikirimi. Kembalikan satu penerima, atau tolak kartunya.");
    const empty = kept.find(({ text }) => !text.trim());
    if (empty) return setProblem(`Pesan untuk ${recipientOf(form, empty)?.customerName} masih kosong. Tulis isinya, atau pilih Jangan kirim.`);
    const value = kept.map(({ order_code, text, payment_link }) => ({ order_code, text: text.trim(), payment_link }));
    run(() => onDecide({ kind: "approve", value, messagesSeen: newMessages.length }));
  }

  const actions = isRejecting ? (
    <RejectForm
      isAboutPrice={false}
      reader={readerOf(frame.approval)}
      isSending={isSending}
      onReject={(note) => run(() => onDecide({ kind: "reject", note }))}
      onCancel={() => {
        setRejecting(false);
        setTurnedBack(true);
      }}
    />
  ) : (
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-disabled={isSending} onClick={approve} className={`${MAIN_BUTTON} w-full`}>
        {isSending ? "Menyimpan keputusanmu…" : `${card.button} ${formatField(form.field, kept)}`}
      </button>
      {/* Fokus kembali ke sini hanya sesudah penolakannya diurungkan, bukan saat kartunya baru muncul. */}
      <button type="button" autoFocus={hasTurnedBack} onClick={() => setRejecting(true)} className={PLAIN_BUTTON}>
        Tolak semuanya
      </button>
    </div>
  );

  return (
    <CardFrame {...frame} badge="Perlu restu" problem={problem} actions={actions}>
      <ul className="mt-3 grid gap-3">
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

// autoFocus: tombol yang ditekan hilang, jadi fokusnya pindah ke yang menggantikannya.
function MessageItem({ item, recipient: { customerName, orderCode, about, lastContact }, onChange }: ItemProps) {
  const [isEditing, setEditing] = useState(false);
  const [hasReturned, setReturned] = useState(false);

  if (item.isDropped) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-x-3 rounded-m border border-dashed border-garis-kuat px-3 py-1 text-sm">
        <span>{customerName} tidak dikirimi.</span>
        <button
          type="button"
          autoFocus
          onClick={() => {
            onChange({ isDropped: false });
            setReturned(true);
          }}
          className={SMALL_BUTTON}
        >
          Kirimi lagi
        </button>
      </li>
    );
  }
  return (
    <li className="rounded-m border border-garis px-3 pt-3">
      <h4 className="font-semibold">{customerName}</h4>
      <p className="text-sm text-tinta-2">{about}</p>
      {lastContact && <p className="text-sm font-semibold text-tunggu">{lastContact}</p>}
      {isEditing ? (
        <textarea
          aria-label={`Pesan untuk ${customerName}`}
          autoFocus
          rows={5}
          maxLength={600}
          value={item.text}
          onChange={(event) => onChange({ text: event.target.value })}
          className="mt-2 block w-full scroll-mb-44 resize-none rounded-m border border-garis-kuat bg-permukaan px-3 py-2 text-sm"
        />
      ) : (
        <p className="mt-2 rounded-m bg-agen-lembut px-3 py-2 text-sm wrap-anywhere whitespace-pre-line">{item.text}</p>
      )}
      {item.payment_link && <p className="mt-1 text-xs text-tinta-2">Tautan bayar {orderCode} ditempelkan di akhir pesan.</p>}
      <div className="flex flex-wrap gap-x-4">
        <button type="button" aria-label={`${isEditing ? "Selesai menyunting" : "Sunting"} pesan untuk ${customerName}`} onClick={() => setEditing(!isEditing)} className={SMALL_BUTTON}>
          {isEditing ? "Selesai menyunting" : "Sunting"}
        </button>
        <button type="button" autoFocus={hasReturned} aria-label={`Jangan kirim ke ${customerName}`} onClick={() => onChange({ isDropped: true })} className={SMALL_BUTTON}>
          Jangan kirim
        </button>
      </div>
    </li>
  );
}

// scroll-mb: yang difokus lewat Tab tidak bersembunyi di balik tombol yang menempel di dasar kartu.
const SMALL_BUTTON = "min-h-11 scroll-mb-44 cursor-pointer text-sm font-semibold underline underline-offset-4";
