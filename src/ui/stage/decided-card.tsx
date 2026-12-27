"use client";

import { useEffect, useRef } from "react";
import { discountImpact } from "@/lib/money";
import { SHEET_HIT, Stamping } from "@/ui/stamp/stamping";
import type { CardApproval } from "./card-frame";
import { Headline } from "./impact";
import { isStamped, labelOf, Verdict } from "./verdict";

type Props = { approval: CardApproval; ownerName: string; isFresh: boolean };

// Keputusan terakhir: notanya tanpa sobekan lagi, dengan cap pemiliknya. isFresh: baru saja diputuskan di layar ini.
export function DecidedCard({ approval, ownerName, isFresh }: Props) {
  const hasStamp = isStamped(approval);
  const total = totalOf(approval);
  const heading = useRef<HTMLHeadingElement>(null);
  // Tombol yang ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke sini. Yang sudah pindah ke tempat lain tidak direbut.
  useEffect(() => {
    if (isFresh && document.activeElement === document.body) heading.current?.focus();
  }, [isFresh]);
  return (
    <div className={`self-start shadow-kertas ${isFresh ? SHEET_HIT : ""}`}>
      <div aria-hidden className="lubang-atas h-2.5 bg-kertas" />
      <div className="@container bg-kertas px-5 pt-2 pb-5 @max-3xs:px-3">
        <h3 ref={heading} tabIndex={-1} className="text-xl leading-snug font-bold">
          {approval.card.title}
        </h3>
        {total && <Headline {...total} />}
        {hasStamp && (
          <div className="mx-auto my-4 w-fit max-w-full">
            <Stamping isApproved={approval.status !== "rejected"} name={ownerName} time={approval.decidedAt ?? ""} isFresh={isFresh} className="w-66 max-w-[70cqi]" />
          </div>
        )}
        <Verdict {...approval} isLarge />
      </div>
    </div>
  );
}

// Total pesanannya sesudah diskon yang disetujui, yang bisa lain dari yang diminta.
function totalOf({ card: { form }, status, change }: CardApproval) {
  if (form?.field !== "percent" || !["approved", "edited_approved"].includes(status)) return null;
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
