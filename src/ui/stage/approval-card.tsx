"use client";

import { Stamp } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import { formatField, formatRupiah } from "@/lib/money";
import { useAction } from "@/ui/use-action";
import { forgetDraft } from "@/ui/use-draft";
import { CardFrame, readerOf, type CardApproval, type CardProps } from "./card-frame";
import { EditField, isWithinLimit, type NumberForm } from "./edit-field";
import { DiscountNote, DiscountTotal, Headline, Impact, ImpactTotal } from "./impact";
import { RejectForm } from "./reject-form";

const EDIT = { percent: "Ubah persennya", amount_idr: "Ubah jumlahnya" };

// Kartu Restu untuk satu aksi (PRD §5.6): setujui, ubah lalu setujui, atau tolak.
export function ApprovalCard({ form, onDecide, ...frame }: CardProps & { form: NumberForm | null }) {
  const { id, card, newMessages, isProposal, canSaveNote } = frame.approval;
  const { isSending, problem, setProblem, run } = useAction();
  const [value, setValue] = useState(form?.value ?? 0);
  const [isEditing, setEditing] = useState(false);
  const [isRejecting, setRejecting] = useState(false);
  const [turnedBackFrom, setTurnedBackFrom] = useState<"edit" | "reject" | null>(null); // Yang baru saja diurungkan.

  // Kartunya selesai, jadi alasan yang sempat diketik tidak diperlukan lagi.
  async function decide(decision: OwnerDecision) {
    if (await run(() => onDecide(decision))) forgetDraft(id);
  }

  function approve() {
    if (form && !isWithinLimit(form, value)) return setProblem(`Isi antara ${formatField(form.field, 1)} dan ${formatField(form.field, form.max)}.`);
    void decide({ kind: "approve", value: form ? value : undefined, messagesSeen: newMessages.length });
  }

  function reject() {
    if (isProposal) return void decide({ kind: "reject" }); // Tidak ada yang membaca alasannya.
    setRejecting(true);
    setProblem(null); // Sebab tadi tentang persetujuannya.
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
      problem={problem}
      draftKey={id}
      onReject={(given) => decide({ kind: "reject", ...given })}
      onCancel={() => {
        setRejecting(false);
        setProblem(null);
        setTurnedBackFrom("reject");
      }}
    />
  ) : (
    <>
      {/* Selama nilainya diubah, mistarnya menggantikan dua tombol lain: di ponsel yang pendek tidak semuanya muat, dan yang
          tidak ikut menempel tertutup oleh yang menempel. */}
      {isEditing && form && (
        <EditField
          form={form}
          value={value}
          onChange={change}
          onCancel={() => {
            change(form.value);
            setEditing(false);
            setTurnedBackFrom("edit");
          }}
        />
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        <button type="button" aria-disabled={isSending} onClick={approve} className={`tombol tombol-setuju min-h-14 px-4 text-lg ${form ? "w-full @max-xs:px-2" : "grow-5 @max-xs:text-base"}`}>
          <Stamp size={22} strokeWidth={2} className={isSending ? "motion-safe:animate-bounce" : ""} aria-hidden />
          {isSending ? "Menyimpan keputusanmu…" : `${card.button}${form ? ` ${formatField(form.field, value)}` : ""}`}
        </button>
        {/* Fokus kembali ke kedua tombol ini hanya sesudah langkahnya diurungkan, bukan saat kartunya baru muncul. */}
        {!isEditing && form && (
          <button type="button" autoFocus={turnedBackFrom === "edit"} onClick={() => setEditing(true)} className="tombol tombol-polos grow basis-0 px-3 whitespace-nowrap">
            {EDIT[form.field]}
          </button>
        )}
        {!isEditing && (
          <button
            type="button"
            autoFocus={turnedBackFrom === "reject"}
            onClick={reject}
            className={`tombol tombol-polos grow ${form ? "basis-0 px-3" : "min-h-14 px-4"}`}
          >
            Tolak
          </button>
        )}
      </div>
    </>
  );

  const { isLoose } = frame;
  const amount = !form ? (
    <ImpactTotal lines={card.impact} isStacked={isLoose} />
  ) : form.field === "percent" ? (
    <DiscountTotal form={form} percent={value} isStacked={isLoose} />
  ) : (
    <Headline label="Dikembalikan" after={formatRupiah(value)} isStacked={isLoose} />
  );

  return (
    <CardFrame {...frame} badge="Perlu restu" problem={isRejecting ? null : problem} amount={isLoose || isRejecting ? null : amount} actions={actions}>
      {card.picture && <SentPicture {...card.picture} />}
      {form?.field === "percent" ? (
        <DiscountNote form={form} percent={value}>
          {isLoose && amount}
        </DiscountNote>
      ) : (
        <Impact lines={card.impact}>{isLoose && amount}</Impact>
      )}
    </CardFrame>
  );
}

// Gambarnya di samping yang terbaca di dalamnya, supaya pemilik bisa mencocokkannya dengan rekeningnya.
const SentPicture = ({ url, caption }: NonNullable<CardApproval["card"]["picture"]>) => (
  <a href={url} target="_blank" className="mt-3 flex items-center gap-3 rounded-s bg-air p-2.5 text-sm hover:bg-garis/60">
    <Image src={url} alt="" width={640} height={860} unoptimized className="h-28 w-auto shrink-0 border border-garis bg-kertas" />
    <span>
      <span className="block font-bold underline decoration-[1.5px] underline-offset-4">Lihat gambar dari pelanggan</span>
      {caption}
    </span>
  </a>
);
