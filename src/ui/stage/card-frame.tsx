"use client";

import { Hourglass } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalView } from "@/agent/approvals/read";
import { Problem } from "@/ui/problem";

// Kartu dari misi dan usulan Naik Kepercayaan tidak punya pelanggan.
export type CardApproval = Omit<ApprovalView, "customerId" | "customerName"> & { customerId: string | null; customerName: string | null };

export type CardProps = {
  approval: CardApproval;
  isFirst: boolean;
  onDecide: (decision: OwnerDecision) => Promise<string | null>;
  source: ReactNode; // Jalan ke percakapan atau misi asalnya. null bila sudah terbuka di layar.
};

// Yang diketik pemilik di kartunya sampai ke model, jadi disebut untuk apa.
export const readerOf = ({ customerId }: CardApproval) => (customerId ? "Dibaca AI untuk membalas pelanggan." : "Dibaca AI untuk melanjutkan misimu.");

const BUTTON = "min-h-11 cursor-pointer rounded-m px-4 py-2 font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";
export const MAIN_BUTTON = `${BUTTON} bg-tunggu-isi text-tinta`;
export const PLAIN_BUTTON = `${BUTTON} grow border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

type FrameProps = Omit<CardProps, "onDecide"> & { badge: string; problem: string | null; actions: ReactNode; children: ReactNode };

// Bagian yang sama di semua Kartu Restu yang menunggu. Atribut name membuat peramban hanya membuka satu kartu: satu
// layar, satu keputusan.
export function CardFrame({ approval, isFirst, source, badge, problem, actions, children }: FrameProps) {
  const { card, customerName, minutesLeft, newMessages } = approval;
  const frame = useRef<HTMLDetailsElement>(null);
  // Kabar yang datang selagi halamannya dimuat membuat React merakit ulang kartunya, sementara salinan dari server belum
  // dibuang. Karena namanya sama, peramban menutup kartu yang baru, jadi dibuka lagi di sini.
  useLayoutEffect(() => {
    if (isFirst && frame.current) frame.current.open = true;
  }, [isFirst]);
  return (
    <details ref={frame} name="kartu-restu" open={isFirst} className="group rounded-m border-2 border-tunggu-isi bg-permukaan shadow-kartu">
      <summary className="cursor-pointer list-none p-4 group-open:pb-0 @max-3xs:px-2 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1 rounded-s bg-tunggu-lembut px-2 py-0.5 font-semibold text-tunggu">
            <Hourglass size={16} strokeWidth={1.75} aria-hidden /> {badge}
          </span>
          {minutesLeft} menit, lalu batal otomatis
        </span>
        <h3 className="mt-2 text-lg leading-snug font-bold">{card.title}</h3>
        <span className="text-sm font-semibold underline underline-offset-4 group-open:hidden">Baca {customerName ? `permintaan ${customerName}` : "permintaannya"}</span>
      </summary>

      <div className="px-4 @max-3xs:px-2">
        {card.quote && (
          <p className="mt-2 line-clamp-4 text-sm wrap-anywhere text-tinta-2">
            {customerName ?? "Perintahmu"}: “{card.quote}”
          </p>
        )}
        {children}
        <details className="mt-1 text-sm">
          <summary className="min-h-11 scroll-mb-44 cursor-pointer content-center font-semibold">Bahan pertimbangan</summary>
          <ul className="grid gap-1 pb-3 text-tinta-2">
            {card.evidence.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
            <li>
              Risiko {card.risk}. {card.undo}
            </li>
            <li>Aturan {approval.ruleId}</li>
          </ul>
        </details>
        {source}
      </div>

      {/* Menempel di dasar panel, jadi tombolnya selalu terjangkau ibu jari walau isi kartunya panjang. Letak dasarnya
          ditentukan layar yang memuat kartunya: dasar panel di Panggung Demo, navigasi bawah di konsol. */}
      <div className="sticky bottom-(--dasar-lekat) rounded-b-m border-t border-garis bg-permukaan px-4 py-3 @max-3xs:px-2">
        <div role="status">
          {newMessages.length > 0 && (
            <div className="mb-3 rounded-s bg-tunggu-lembut px-3 py-2 text-sm">
              <p className="font-semibold">{customerName ?? "Pelanggan"} menulis lagi:</p>
              {newMessages.map((text, index) => (
                <p key={index} className="wrap-anywhere">
                  “{text}”
                </p>
              ))}
            </div>
          )}
        </div>
        <Problem text={problem} />
        {actions}
      </div>
    </details>
  );
}

export const Reason = ({ title, text }: { title: string; text: string | null }) =>
  text && (
    <p className="mt-2 text-sm">
      <strong>{title}:</strong> {text}
    </p>
  );
