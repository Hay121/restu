"use client";

import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import { discountImpact, formatField } from "@/lib/money";
import { CardFrame, MAIN_BUTTON, PLAIN_BUTTON, Reason, readerOf, type CardApproval, type CardProps } from "./card-frame";
import { EditField, isWithinLimit, type NumberForm } from "./edit-field";
import { RejectForm } from "./reject-form";
import { useAction } from "@/ui/use-action";
import { forgetDraft } from "@/ui/use-draft";

const EDIT = { percent: "Ubah persennya", amount_idr: "Ubah jumlahnya" };

// Kartu Restu untuk satu aksi (PRD §5.6): setujui, ubah lalu setujui, atau tolak.
export function ApprovalCard({ form, onDecide, ...frame }: CardProps & { form: NumberForm | null }) {
  const { id, card, reason, policyReason, newMessages, isProposal, canSaveNote } = frame.approval;
  const { isSending, problem, setProblem, run } = useAction();
  const [value, setValue] = useState(form?.value ?? 0);
  const [isEditing, setEditing] = useState(false);
  const [isRejecting, setRejecting] = useState(false);
  const [hasTurnedBack, setTurnedBack] = useState(false);

  // Kartunya selesai, jadi alasan yang sempat diketik tidak diperlukan lagi.
  async function decide(decision: OwnerDecision) {
    if (await run(() => onDecide(decision))) forgetDraft(id);
  }

  function approve() {
    if (form && !isWithinLimit(form, value)) return setProblem(`Isi antara ${formatField(form.field, 1)} dan ${formatField(form.field, form.max)}.`);
    void decide({ kind: "approve", value: form ? value : undefined, messagesSeen: newMessages.length });
  }

  function change(next: number) {
    setValue(next);
    setProblem(null);
  }

  const actions = isRejecting ? (
    <RejectForm
      isAboutPrice={form?.field === "percent"}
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
      {/* Fokus kembali ke sini hanya sesudah penolakannya diurungkan, bukan saat kartunya baru muncul. Usulan batas langsung
          ditolak, karena tidak ada yang membaca alasannya. */}
      <button type="button" autoFocus={hasTurnedBack} onClick={() => (isProposal ? void decide({ kind: "reject" }) : setRejecting(true))} className={PLAIN_BUTTON}>
        Tolak
      </button>
    </div>
  );

  return (
    <CardFrame {...frame} badge="Perlu restu" problem={problem} actions={actions}>
      {card.picture && <SentPicture {...card.picture} />}
      <Impact lines={form?.field === "percent" ? discountImpact(form, value) : card.impact} />
      {isEditing && form && <EditField form={form} value={value} onChange={change} />}
      <Reason title="Alasan Restu" text={reason} />
      <Reason title="Kenapa ditanyakan" text={policyReason} />
    </CardFrame>
  );
}

// Gambarnya di samping yang terbaca di dalamnya, supaya pemilik bisa mencocokkannya dengan rekeningnya.
const SentPicture = ({ url, caption }: NonNullable<CardApproval["card"]["picture"]>) => (
  <a href={url} target="_blank" className="mt-3 flex items-center gap-3 rounded-s border border-garis p-2 text-sm hover:bg-manual-lembut">
    <Image src={url} alt="" width={640} height={860} unoptimized className="h-24 w-auto shrink-0 rounded-s border border-garis" />
    <span>
      <span className="block font-semibold underline underline-offset-4">Lihat gambar dari pelanggan</span>
      {caption}
    </span>
  </a>
);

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
