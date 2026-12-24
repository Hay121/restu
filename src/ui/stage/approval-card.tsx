"use client";

import { ArrowRight, Hourglass } from "lucide-react";
import { useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalView } from "@/agent/approvals/read";
import { discountImpact } from "@/lib/money";
import { RejectForm } from "./reject-form";

type Props = {
  approval: ApprovalView;
  isFirst: boolean;
  onDecide: (decision: OwnerDecision) => Promise<string | null>;
  onOpenChat: (() => void) | null; // null bila percakapannya sudah terbuka di layar.
};

const BUTTON = "min-h-11 cursor-pointer rounded-m px-4 py-2 font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";
const PLAIN_BUTTON = `${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

// Kalimat untuk pembaca layar dan untuk bilah di tab lain.
export const askingLine = ({ customerName, card }: ApprovalView) =>
  `Restu minta izin untuk ${customerName}: ${card.title.charAt(0).toLowerCase()}${card.title.slice(1)}.`;

// Kartu Restu yang menunggu (PRD §5.6). Atribut name membuat peramban hanya membuka satu kartu: satu layar, satu keputusan.
export function ApprovalCard({ approval, isFirst, onDecide, onOpenChat }: Props) {
  const { card, customerName, minutesLeft, newMessages } = approval;
  const discount = card.form?.field === "percent" ? card.form : null;
  const [percent, setPercent] = useState(discount?.value ?? 0);
  const [isEditing, setEditing] = useState(false);
  const [isRejecting, setRejecting] = useState(false);
  const [hasTurnedBack, setTurnedBack] = useState(false);
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Bila diterima, kartunya diganti kartu yang sudah dicap. Bila tidak, sebabnya tampil di sini.
  async function decide(decision: OwnerDecision) {
    if (isSending) return;
    setSending(true);
    setProblem(await onDecide(decision));
    setSending(false);
  }

  const approve = () => decide({ kind: "approve", value: discount ? percent : undefined, messagesSeen: newMessages.length });

  return (
    <details name="kartu-restu" open={isFirst} className="group rounded-m border-2 border-tunggu-isi bg-permukaan shadow-kartu">
      <summary className="cursor-pointer list-none p-4 group-open:pb-0 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1 rounded-s bg-tunggu-lembut px-2 py-0.5 font-semibold text-tunggu">
            <Hourglass size={16} strokeWidth={1.75} aria-hidden /> Perlu restu
          </span>
          {minutesLeft} menit, lalu batal otomatis
        </span>
        <h3 className="mt-2 text-lg leading-snug font-bold">{card.title}</h3>
        <span className="text-sm font-semibold underline underline-offset-4 group-open:hidden">Baca permintaan {customerName}</span>
      </summary>

      <div className="px-4">
        {card.quote && (
          <p className="mt-2 line-clamp-4 text-sm wrap-anywhere text-tinta-2">
            {customerName}: “{card.quote}”
          </p>
        )}
        <Impact lines={discount ? discountImpact(discount, percent) : card.impact} />
        {isEditing && discount && (
          <label className="mt-3 block text-sm font-semibold">
            Diskon {percent}%
            <input
              type="range"
              autoFocus
              min={1}
              max={discount.max}
              value={percent}
              aria-valuetext={`${percent} persen`}
              onChange={(event) => setPercent(event.target.valueAsNumber)}
              className="mt-1 block min-h-11 w-full scroll-mb-44 cursor-pointer accent-tinta"
            />
          </label>
        )}

        <p className="mt-3 text-sm">
          <strong>Alasan Restu:</strong> {approval.reason}
        </p>
        <p className="mt-1 text-sm">
          <strong>Kenapa ditanyakan:</strong> {approval.policyReason}
        </p>
        <details className="mt-1 text-sm">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Bahan pertimbangan</summary>
          <ul className="grid gap-1 pb-3 text-tinta-2">
            {card.evidence.map((line) => (
              <li key={line}>{line}</li>
            ))}
            <li>
              Risiko {card.risk}. {card.undo}
            </li>
            <li>Aturan {approval.ruleId}</li>
          </ul>
        </details>
        {onOpenChat && (
          <button type="button" onClick={onOpenChat} className="min-h-11 cursor-pointer text-sm font-semibold underline underline-offset-4">
            Buka percakapan {customerName}
          </button>
        )}
      </div>

      {/* Menempel di dasar panel, jadi tombolnya selalu terjangkau ibu jari walau isi kartunya panjang. Minus empat
          menutup jarak bawah panelnya. */}
      <div className="sticky -bottom-4 rounded-b-m border-t border-garis bg-permukaan px-4 py-3">
        <div role="status">
          {newMessages.length > 0 && (
            <div className="mb-3 rounded-s bg-tunggu-lembut px-3 py-2 text-sm">
              <p className="font-semibold">{customerName} menulis lagi:</p>
              {newMessages.map((text, index) => (
                <p key={index} className="wrap-anywhere">
                  “{text}”
                </p>
              ))}
            </div>
          )}
        </div>
        {problem && (
          <p role="alert" className="mb-3 text-sm font-semibold text-tolak">
            {problem}
          </p>
        )}
        {isRejecting ? (
          <RejectForm
            isAboutPrice={discount !== null}
            isSending={isSending}
            onReject={(note) => decide({ kind: "reject", note })}
            onCancel={() => {
              setRejecting(false);
              setTurnedBack(true);
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-disabled={isSending} onClick={approve} className={`${BUTTON} w-full bg-tunggu-isi text-tinta`}>
              {isSending ? "Menyimpan keputusanmu…" : `${card.button}${discount ? ` ${percent}%` : ""}`}
            </button>
            {discount && (
              <button
                type="button"
                aria-expanded={isEditing}
                onClick={() => {
                  setPercent(discount.value);
                  setEditing(!isEditing);
                }}
                className={`${PLAIN_BUTTON} grow`}
              >
                {isEditing ? `Kembali ke ${discount.value}%` : "Ubah persennya"}
              </button>
            )}
            {/* Fokus kembali ke sini hanya sesudah penolakannya diurungkan, bukan saat kartunya baru muncul. */}
            <button type="button" autoFocus={hasTurnedBack} onClick={() => setRejecting(true)} className={`${PLAIN_BUTTON} grow`}>
              Tolak
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

const Impact = ({ lines }: { lines: ApprovalView["card"]["impact"] }) => (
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
