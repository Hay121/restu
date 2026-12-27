"use client";

import { Hourglass, MessageCircleQuestionMark } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalView } from "@/agent/approvals/read";
import { Avatar } from "@/ui/avatar";
import { CarbonCopies, TearStrip } from "@/ui/paper/slip";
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

type FrameProps = Omit<CardProps, "onDecide"> & { badge: "Perlu restu" | "Perlu jawaban"; problem: string | null; actions: ReactNode; children: ReactNode };

// Bagian yang sama di semua Kartu Restu yang menunggu: nota rangkap tiga dengan sobekan kuning di atasnya. Atribut name
// membuat peramban hanya membuka satu kartu: satu layar, satu keputusan.
export function CardFrame({ approval, isFirst, source, badge, problem, actions, children }: FrameProps) {
  const { card, customerName, newMessages } = approval;
  const frame = useRef<HTMLDetailsElement>(null);
  // Kabar yang datang selagi halamannya dimuat membuat React merakit ulang kartunya, sementara salinan dari server belum
  // dibuang. Karena namanya sama, peramban menutup kartu yang baru, jadi dibuka lagi di sini.
  useLayoutEffect(() => {
    if (isFirst && frame.current) frame.current.open = true;
  }, [isFirst]);
  const Icon = badge === "Perlu restu" ? Hourglass : MessageCircleQuestionMark;
  return (
    <div className="relative isolate mr-2.5 mb-3 self-start">
      <CarbonCopies />
      <details ref={frame} name="kartu-restu" open={isFirst} className="group shadow-kertas">
        <summary className="block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <TearStrip className="bg-tunggu-isi text-tinta">
            <span className="inline-flex items-center gap-2 text-base font-extrabold">
              <Icon size={19} strokeWidth={2.1} aria-hidden /> {badge}
            </span>
            <TimeLeft {...approval} />
          </TearStrip>
          <span className="block bg-kertas px-5 pt-1.5 pb-4 group-open:pb-0 @max-3xs:px-3">
            <h3 className="text-xl leading-snug font-bold">{card.title}</h3>
            <span className="mt-1 inline-block text-sm font-bold underline decoration-[1.5px] underline-offset-4 group-open:hidden">Baca {customerName ? `permintaan ${customerName}` : "permintaannya"}</span>
          </span>
        </summary>

        <div className="@container bg-kertas px-5 pb-3 @max-3xs:px-3">
          {card.quote && (
            <div className="mt-3 flex items-start gap-2.5">
              {customerName && <Avatar name={customerName} size="s" />}
              <p className="line-clamp-4 min-w-0 rounded-m rounded-tl-none bg-air px-3 py-2 text-sm wrap-anywhere">
                {customerName ?? "Perintahmu"}: “{card.quote}”
              </p>
            </div>
          )}
          {children}
          <ul className="mt-3 grid gap-1 border-t-[1.5px] border-garis pt-3 text-sm text-tinta-2">
            {card.evidence.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
            <li>
              Risiko {card.risk}. {card.undo}
            </li>
            <li>Aturan {approval.ruleId}</li>
          </ul>
          {source}
        </div>

        {/* Menempel di dasar panel, jadi tombolnya selalu terjangkau ibu jari walau isi kartunya panjang. Letak dasarnya
            ditentukan layar yang memuat kartunya: dasar panel di Panggung Demo, navigasi bawah di konsol. */}
        <div className="@container sticky bottom-(--dasar-lekat) z-10 border-t-[1.5px] border-garis bg-kertas px-5 pt-3 pb-4 @max-3xs:px-3">
          <div role="status">
            {newMessages.length > 0 && (
              <div className="mb-3 rounded-s bg-tunggu-lembut px-3 py-2 text-sm">
                <p className="font-bold">{customerName ?? "Pelanggan"} menulis lagi:</p>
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
    </div>
  );
}

// Sisa waktunya juga terlihat sebagai garis yang memendek. Rekaman Mode Tur dibuat sebelum ada minutesGiven.
const TimeLeft = ({ minutesLeft, minutesGiven }: Pick<CardApproval, "minutesLeft"> & { minutesGiven?: number }) => (
  <>
    <span className="tabular-nums">{minutesLeft} menit, lalu batal otomatis</span>
    {minutesGiven && (
      <span aria-hidden className="block h-1 basis-full overflow-hidden rounded-full bg-tinta/20">
        <span style={{ width: `${Math.min(100, (minutesLeft / minutesGiven) * 100)}%` }} className="block h-full rounded-full bg-tinta motion-safe:transition-[width] motion-safe:duration-700" />
      </span>
    )}
  </>
);

export const Reason = ({ title, text }: { title: string; text: string | null }) =>
  text && (
    <p className="mt-2 text-sm">
      <strong className="font-bold">{title}:</strong> {text}
    </p>
  );
