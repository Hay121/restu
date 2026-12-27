"use client";

import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { discountImpact } from "@/lib/money";
import { SHEET_HIT, Stamping } from "@/ui/stamp/stamping";
import { Unbroken } from "@/ui/unbroken";
import type { CardApproval } from "./card-frame";
import { BlankLines } from "./card-parts";
import { Headline } from "./impact";
import { calledAs } from "./speech";
import { isStamped, labelOf, Verdict } from "./verdict";

type Props = {
  approval: CardApproval;
  ownerName: string;
  isFresh: boolean;
  results?: string[]; // Yang dikerjakan Restu sesudah keputusan ini, bila sudah diketahui.
  isLoose?: boolean; // Berjajar dengan kartu lain, jadi setinggi dan selebar tempatnya.
  onOpenChat?: (customerId: string) => void; // Bila pelanggannya sudah dibalas. Di layar lebar balasannya sudah terlihat.
};

// Keputusan terakhir: notanya tanpa sobekan lagi, dengan cap pemiliknya. isFresh: baru saja diputuskan di layar ini.
export function DecidedCard({ approval, ownerName, isFresh, results = [], isLoose = false, onOpenChat }: Props) {
  const { customerId, customerName } = approval;
  const hasStamp = isStamped(approval);
  const total = totalOf(approval);
  const heading = useRef<HTMLHeadingElement>(null);
  // Tombol yang ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke sini. Yang sudah pindah ke tempat lain tidak direbut.
  useEffect(() => {
    if (isFresh && document.activeElement === document.body) heading.current?.focus();
  }, [isFresh]);
  return (
    <div data-kartu className={`shadow-kertas ${isLoose ? "mr-2.5 mb-3 flex w-full min-w-0 flex-col" : "self-start"} ${isFresh ? SHEET_HIT : ""}`}>
      <div aria-hidden className="lubang-atas h-2.5 bg-kertas" />
      <div className="@container flex grow flex-col bg-kertas px-5 pt-2 pb-5 @max-3xs:px-3">
        <div data-kepala>
          <h3 ref={heading} tabIndex={-1} className="text-xl leading-snug font-bold">
            <Unbroken text={approval.card.title} />
          </h3>
          {total && (
            <div className="mt-3">
              <Headline {...total} isStacked={isLoose} />
            </div>
          )}
          {hasStamp && (
            <div className="mx-auto my-4 w-fit max-w-full">
              <Stamping isApproved={approval.status !== "rejected"} name={ownerName} time={approval.decidedAt ?? ""} isFresh={isFresh} className="w-66 max-w-[70cqi]" />
            </div>
          )}
          <div className={hasStamp ? "" : "mt-2.5 border-t-[1.5px] border-garis pt-1.5"}>
            {/* Judul dan totalnya sudah menyebut hasilnya, jadi tidak diulang. */}
            <Verdict {...approval} outcome={total ? null : approval.outcome} isLarge />
          </div>
        </div>
        {results.length > 0 && (
          <ul className="mt-3 grid gap-1.5 border-t-[1.5px] border-garis pt-3 text-sm">
            {results.map((text, index) => (
              <li key={index} className="flex items-start gap-2 motion-safe:animate-cetak">
                <Check size={18} strokeWidth={2.4} className="mt-px shrink-0" aria-hidden />{" "}
                <span>
                  <Unbroken text={text} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {onOpenChat && customerId && customerName && (
          <button type="button" onClick={() => onOpenChat(customerId)} className="tombol tombol-polos tombol-kecil mt-4 w-full lg:hidden">
            Lihat balasan ke {calledAs(customerName)}
          </button>
        )}
        {isLoose && <BlankLines />}
      </div>
    </div>
  );
}

// Total pesanannya sesudah diskon yang disetujui, yang bisa lain dari yang diminta. Tidak ada bila diskonnya tidak jadi dipasang.
function totalOf({ card: { form }, status, change, outcome }: CardApproval) {
  if (form?.field !== "percent" || !["approved", "edited_approved"].includes(status) || outcome?.isDone === false) return null;
  return discountImpact(form, change ? parseInt(change, 10) : form.value)[0];
}

export const EarlierDecisions = ({ approvals }: { approvals: CardApproval[] }) => (
  <details className="text-sm">
    <summary className="min-h-11 cursor-pointer content-center text-base font-bold">Diputuskan sebelumnya</summary>
    <ul className="grid gap-3 bg-kertas px-5 py-4 shadow-kertas">
      {approvals.map((approval) => (
        <li key={approval.id} className="not-first:border-t-[1.5px] not-first:border-garis not-first:pt-3">
          <p className="font-bold">
            {approval.decidedAt} {labelOf(approval)}: {approval.card.title}
          </p>
          <Verdict {...approval} />
        </li>
      ))}
    </ul>
  </details>
);
