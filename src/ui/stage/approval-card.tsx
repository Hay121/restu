"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { discountImpact, formatField } from "@/lib/money";
import { CardFrame, MAIN_BUTTON, PLAIN_BUTTON, Reason, readerOf, type CardApproval, type CardProps } from "./card-frame";
import { EditField, isWithinLimit } from "./edit-field";
import { RejectForm } from "./reject-form";
import { useAction } from "@/ui/use-action";

const EDIT = { percent: "Ubah persennya", amount_idr: "Ubah jumlahnya" };

// Kalimat untuk bilah di tab lain, lalu yang lengkap untuk pembaca layar.
export const askingLine = ({ customerName, isQuestion }: CardApproval) => `Restu ${isQuestion ? "bertanya soal" : "minta izin untuk"} ${customerName ?? "misimu"}`;
export const askingSentence = (approval: CardApproval) =>
  approval.isQuestion
    ? `${askingLine(approval)}: ${approval.card.title}`
    : `${askingLine(approval)}: ${approval.card.title.charAt(0).toLowerCase()}${approval.card.title.slice(1)}.`;

// Kartu Restu untuk satu aksi (PRD §5.6): setujui, ubah lalu setujui, atau tolak.
export function ApprovalCard({ onDecide, ...frame }: CardProps) {
  const { card, reason, policyReason, newMessages } = frame.approval;
  const form = card.form?.field === "answer" ? null : card.form;
  const { isSending, problem, setProblem, run } = useAction();
  const [value, setValue] = useState(form?.value ?? 0);
  const [isEditing, setEditing] = useState(false);
  const [isRejecting, setRejecting] = useState(false);
  const [hasTurnedBack, setTurnedBack] = useState(false);

  function approve() {
    if (form && !isWithinLimit(form, value)) return setProblem(`Isi antara ${formatField(form.field, 1)} dan ${formatField(form.field, form.max)}.`);
    run(() => onDecide({ kind: "approve", value: form ? value : undefined, messagesSeen: newMessages.length }));
  }

  function change(next: number) {
    setValue(next);
    setProblem(null);
  }

  const actions = isRejecting ? (
    <RejectForm
      isAboutPrice={form?.field === "percent"}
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
        {isSending ? "Menyimpan keputusanmu…" : `${card.button}${form ? ` ${formatField(form.field, value)}` : ""}`}
      </button>
      {form && (
        <button
          type="button"
          aria-expanded={isEditing}
          onClick={() => {
            change(form.value);
            setEditing(!isEditing);
          }}
          className={PLAIN_BUTTON}
        >
          {isEditing ? "Batal ubah" : EDIT[form.field]}
        </button>
      )}
      {/* Fokus kembali ke sini hanya sesudah penolakannya diurungkan, bukan saat kartunya baru muncul. */}
      <button type="button" autoFocus={hasTurnedBack} onClick={() => setRejecting(true)} className={PLAIN_BUTTON}>
        Tolak
      </button>
    </div>
  );

  return (
    <CardFrame {...frame} badge="Perlu restu" problem={problem} actions={actions}>
      <Impact lines={form?.field === "percent" ? discountImpact(form, value) : card.impact} />
      {isEditing && form && <EditField form={form} value={value} onChange={change} />}
      <Reason title="Alasan Restu" text={reason} />
      <Reason title="Kenapa ditanyakan" text={policyReason} />
    </CardFrame>
  );
}

const Impact = ({ lines }: { lines: CardApproval["card"]["impact"] }) => (
  <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
    {lines.map(({ label, before, after }) => (
      <div key={label}>
        <dt className="text-sm text-tinta-2">{label}</dt>
        <dd className="font-semibold wrap-anywhere tabular-nums">
          {before && (
            <>
              <span className="font-normal text-tinta-2">{before}</span>
              <ArrowRight size={16} strokeWidth={1.75} className="mx-1.5 inline" role="img" aria-label="menjadi" />
            </>
          )}
          {after}
        </dd>
      </div>
    ))}
  </dl>
);
