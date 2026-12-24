import type { RefObject } from "react";
import type { ApprovalView } from "@/agent/approvals/read";
import { StampMark } from "@/ui/stamp-mark";

type Status = Exclude<ApprovalView["status"], "pending">;

const LABEL: Record<Status, string> = {
  approved: "Direstui",
  edited_approved: "Direstui",
  rejected: "Ditolak",
  expired: "Kedaluwarsa",
  cancelled: "Dibatalkan",
};
const NEXT: Record<Status, string> = {
  approved: "Direstui. Restu melanjutkan.",
  edited_approved: "Direstui. Restu melanjutkan.",
  rejected: "Ditolak. Restu akan menawarkan pilihan lain ke pelanggan.",
  expired: "Waktu habis. Aksi dibatalkan dengan aman.",
  cancelled: "Dibatalkan, karena Restu dihentikan lebih dulu.",
};
const statusOf = ({ status }: ApprovalView) => (status === "pending" ? "cancelled" : status);

type Props = { approval: ApprovalView; ownerName: string; isFresh: boolean; headingRef: RefObject<HTMLHeadingElement | null> };

// Keputusan terakhir, dengan cap pemiliknya. Kartu yang tidak sempat diputuskan tidak dicap.
export function DecidedCard({ approval, ownerName, isFresh, headingRef }: Props) {
  const status = statusOf(approval);
  const isStamped = status !== "expired" && status !== "cancelled";
  return (
    <div className={`mt-3 rounded-m border border-garis bg-permukaan p-4 shadow-kartu ${isStamped ? "mb-6 pb-0" : ""}`}>
      <h3 ref={headingRef} tabIndex={-1} className="font-bold">
        {approval.card.title}
      </h3>
      <Verdict {...approval} />
      {isStamped && (
        <div className="mt-2 -mb-3 flex justify-end">
          <StampMark isApproved={status !== "rejected"} name={ownerName} time={approval.decidedAt ?? ""} animation={isFresh ? "now" : "none"} />
        </div>
      )}
    </div>
  );
}

export const EarlierDecisions = ({ approvals }: { approvals: ApprovalView[] }) => (
  <details className="mt-3 text-sm">
    <summary className="min-h-11 cursor-pointer content-center font-semibold">Diputuskan sebelumnya</summary>
    <ul className="grid gap-3 pb-2">
      {approvals.map((approval) => (
        <li key={approval.id}>
          <p className="font-semibold">
            {approval.decidedAt} {LABEL[statusOf(approval)]}: {approval.card.title}
          </p>
          <Verdict {...approval} />
        </li>
      ))}
    </ul>
  </details>
);

const Verdict = (approval: ApprovalView) => (
  <div className="text-sm text-tinta-2">
    {approval.change && <p className="mt-1">Kamu mengubahnya jadi {approval.change}.</p>}
    {approval.note && <p className="mt-1">Alasanmu: {approval.note}</p>}
    <p className="mt-1">{approval.outcome?.text ?? NEXT[statusOf(approval)]}</p>
  </div>
);
