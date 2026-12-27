"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ApprovalView } from "@/agent/approvals/read";
import { CarbonCopies } from "@/ui/paper/slip";
import { Unbroken } from "@/ui/unbroken";
import { BeforeDeciding, CardStrip, Quote, Reason, type Badge } from "./card-parts";
import { LooseCard } from "./loose-card";

// Kartu dari misi dan usulan Naik Kepercayaan tidak punya pelanggan.
export type CardApproval = Omit<ApprovalView, "customerId" | "customerName"> & { customerId: string | null; customerName: string | null };

export type CardProps = {
  approval: CardApproval;
  isFirst: boolean;
  isLoose?: boolean; // Berjajar dengan kartu lain: semuanya langsung bisa diputuskan, jadi yang dilipat pertimbangannya.
  onDecide: (decision: OwnerDecision) => Promise<string | null>;
  source: ReactNode; // Jalan ke percakapan atau misi asalnya. null bila sudah terbuka di layar.
};

// Yang diketik pemilik di kartunya sampai ke model, jadi disebut untuk apa.
export const readerOf = ({ customerId }: CardApproval) => (customerId ? "Dibaca AI untuk membalas pelanggan." : "Dibaca AI untuk melanjutkan misimu.");

export type FrameProps = Omit<CardProps, "onDecide"> & {
  badge: Badge;
  problem: string | null;
  amount?: ReactNode; // Jumlah yang sedang diputuskan. Menempel bersama tombolnya, jadi selalu terbaca saat menekannya.
  actions: ReactNode;
  children: ReactNode; // Yang menentukan keputusannya.
};

// Bagian yang sama di semua Kartu Restu yang menunggu.
export const CardFrame = ({ isLoose = false, ...props }: FrameProps) => (isLoose ? <LooseCard {...props} /> : <FoldingCard {...props} />);

// Nota rangkap tiga dengan sobekan kuning di atasnya. Atribut name membuat peramban hanya membuka satu kartu: satu layar,
// satu keputusan.
function FoldingCard({ approval, isFirst, source, badge, problem, amount, actions, children }: Omit<FrameProps, "isLoose">) {
  const { card, customerName } = approval;
  const frame = useRef<HTMLDetailsElement>(null);
  // Kabar yang datang selagi halamannya dimuat membuat React merakit ulang kartunya, sementara salinan dari server belum
  // dibuang. Karena namanya sama, peramban menutup kartu yang baru, jadi dibuka lagi di sini.
  useLayoutEffect(() => {
    if (isFirst && frame.current) frame.current.open = true;
  }, [isFirst]);
  return (
    <div data-kartu className="relative isolate mr-2.5 mb-3 self-start">
      <CarbonCopies />
      <details ref={frame} name="kartu-restu" open={isFirst} className="group shadow-kertas">
        <summary data-kepala className="block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <CardStrip {...approval} badge={badge} />
          <span className="block bg-kertas px-5 pt-1.5 pb-4 group-open:pb-0 @max-3xs:px-3">
            <h3 className="text-xl leading-snug font-bold">
              <Unbroken text={card.title} />
            </h3>
            {/* Alasan bertanya ikut kepalanya, jadi tetap terbaca walau isinya tertutup kaki kartunya. */}
            {badge === "Perlu restu" && <span className="mt-1 block text-sm leading-snug">{approval.policyReason}</span>}
            <span className="mt-1 inline-block text-sm font-bold underline decoration-[1.5px] underline-offset-4 group-open:hidden">Baca {customerName ? `permintaan ${customerName}` : "permintaannya"}</span>
          </span>
        </summary>

        {/* relative: tanpa ini pemeriksa kontras mengira latar tulisannya salinan karbon di baliknya. Begitu juga di LooseCard. */}
        <div className="@container relative bg-kertas px-5 pb-3 @max-3xs:px-3">
          <Quote {...approval} />
          {children}
          {badge === "Perlu restu" && <Reason title="Alasan Restu" text={approval.reason} />}
          {/* Tepat di bawah notanya, garis terakhir nota sudah memisahkannya. */}
          <ul className="mt-3 grid gap-1 border-t-[1.5px] border-garis pt-3 text-sm text-tinta-2 [dl+&]:border-t-0 [dl+&]:pt-0">
            {card.evidence.map((line, index) => (
              <li key={index}>
                <Unbroken text={line} />
              </li>
            ))}
            <li>
              Risiko {card.risk}. {card.undo}
            </li>
            <li>Aturan {approval.ruleId}</li>
          </ul>
          {source}
        </div>

        {/* Menempel di dasar panel, jadi tombolnya selalu terjangkau ibu jari walau isi kartunya panjang. Letak dasarnya
            ditentukan layar yang memuat kartunya: dasar panel di Panggung Demo, navigasi bawah di konsol. Di layar yang pendek
            sekali ia tidak menempel, supaya isinya kebagian tempat. Bayangannya jatuh ke isi yang lewat di baliknya, tanda
            masih ada yang bisa dibaca. */}
        <div data-kaki className="@container sticky bottom-(--dasar-lekat) z-10 bg-kertas px-5 pt-3 pb-4 shadow-[0_-8px_8px_-6px_rgb(12_42_38/0.35)] @max-3xs:px-3 [@media(max-height:34rem)]:static">
          {amount && <div className="mb-3 empty:hidden">{amount}</div>}
          <BeforeDeciding {...approval} problem={problem} />
          {actions}
        </div>
      </details>
    </div>
  );
}
