"use client";

import { Hourglass } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalView } from "@/agent/approvals/read";

export type CardProps = {
  approval: ApprovalView;
  isFirst: boolean;
  onDecide: (decision: OwnerDecision) => Promise<string | null>;
  onOpenChat: (() => void) | null; // null bila percakapannya sudah terbuka di layar.
};

const BUTTON = "min-h-11 cursor-pointer rounded-m px-4 py-2 font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";
export const MAIN_BUTTON = `${BUTTON} bg-tunggu-isi text-tinta`;
export const PLAIN_BUTTON = `${BUTTON} grow border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

// Bila diterima, kartunya diganti kartu yang sudah diputuskan. Bila tidak, sebabnya tampil di atas tombolnya.
export function useDecision(onDecide: CardProps["onDecide"]) {
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function decide(decision: OwnerDecision) {
    if (isSending) return;
    setSending(true);
    setProblem(await onDecide(decision));
    setSending(false);
  }
  return { isSending, problem, setProblem, decide };
}

type FrameProps = Omit<CardProps, "onDecide"> & { badge: string; problem: string | null; actions: ReactNode; children: ReactNode };

// Bagian yang sama di semua Kartu Restu yang menunggu. Atribut name membuat peramban hanya membuka satu kartu: satu
// layar, satu keputusan.
export function CardFrame({ approval, isFirst, onOpenChat, badge, problem, actions, children }: FrameProps) {
  const { card, customerName, minutesLeft, newMessages } = approval;
  return (
    <details name="kartu-restu" open={isFirst} className="group rounded-m border-2 border-tunggu-isi bg-permukaan shadow-kartu">
      <summary className="cursor-pointer list-none p-4 group-open:pb-0 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1 rounded-s bg-tunggu-lembut px-2 py-0.5 font-semibold text-tunggu">
            <Hourglass size={16} strokeWidth={1.75} aria-hidden /> {badge}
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
        {children}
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
        {actions}
      </div>
    </details>
  );
}

export const Reason = ({ title, text }: { title: string; text: string | null }) => (
  <p className="mt-2 text-sm">
    <strong>{title}:</strong> {text}
  </p>
);
