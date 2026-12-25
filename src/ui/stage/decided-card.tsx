"use client";

import { useEffect, useRef } from "react";
import { StampMark } from "@/ui/stamp-mark";
import type { CardApproval } from "./card-frame";
import { isStamped, labelOf, Verdict } from "./verdict";

type Props = { approval: CardApproval; ownerName: string; isFresh: boolean };

// Keputusan terakhir, dengan cap pemiliknya. isFresh: baru saja diputuskan di layar ini.
export function DecidedCard({ approval, ownerName, isFresh }: Props) {
  const hasStamp = isStamped(approval);
  const heading = useRef<HTMLHeadingElement>(null);
  // Tombol yang ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke sini. Yang sudah pindah ke tempat lain tidak direbut.
  useEffect(() => {
    if (isFresh && document.activeElement === document.body) heading.current?.focus();
  }, [isFresh]);
  return (
    <div className={`mt-3 rounded-m border border-garis bg-permukaan p-4 shadow-kartu @max-3xs:px-2 ${hasStamp ? "mb-6 pb-0" : ""}`}>
      <h3 ref={heading} tabIndex={-1} className="font-bold">
        {approval.card.title}
      </h3>
      <Verdict {...approval} />
      {hasStamp && (
        <div className="mt-2 -mb-3 flex justify-end">
          <StampMark isApproved={approval.status !== "rejected"} name={ownerName} time={approval.decidedAt ?? ""} animation={isFresh ? "now" : "none"} />
        </div>
      )}
    </div>
  );
}

export const EarlierDecisions = ({ approvals }: { approvals: CardApproval[] }) => (
  <details className="mt-3 text-sm">
    <summary className="min-h-11 cursor-pointer content-center font-semibold">Diputuskan sebelumnya</summary>
    <ul className="grid gap-3 pb-2">
      {approvals.map((approval) => (
        <li key={approval.id}>
          <p className="font-semibold">
            {approval.decidedAt} {labelOf(approval)}: {approval.card.title}
          </p>
          <Verdict {...approval} />
        </li>
      ))}
    </ul>
  </details>
);
