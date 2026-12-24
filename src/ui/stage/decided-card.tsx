import type { RefObject } from "react";
import { StampMark } from "@/ui/stamp-mark";
import type { CardApproval } from "./card-frame";

type Status = Exclude<CardApproval["status"], "pending">;

type Texts = Record<Status, string>;
const LABEL: Texts = {
  approved: "Direstui",
  edited_approved: "Direstui",
  rejected: "Ditolak",
  expired: "Kedaluwarsa",
  cancelled: "Dibatalkan",
};
const NEXT: Texts = {
  approved: "Direstui. Restu melanjutkan.",
  edited_approved: "Direstui. Restu melanjutkan.",
  rejected: "Ditolak. Restu akan menawarkan pilihan lain ke pelanggan.",
  expired: "Waktu habis. Aksi dibatalkan dengan aman.",
  cancelled: "Dibatalkan, karena Restu dihentikan lebih dulu.",
};
const QUESTION_LABEL: Texts = { ...LABEL, approved: "Dijawab", rejected: "Dilewati" };
const QUESTION_NEXT: Texts = {
  ...NEXT,
  approved: "Restu melanjutkan dengan jawabanmu.",
  rejected: "Dilewati. Restu membalas pelanggan tanpa jawabanmu.",
  expired: "Waktu habis sebelum kamu menjawab.",
};
// Di misi tidak ada pelanggan yang sedang menunggu balasan.
const MISSION_REJECTED = "Ditolak. Restu melanjutkan misimu tanpa aksi ini.";
const MISSION_SKIPPED = "Dilewati. Restu melanjutkan misimu tanpa jawabanmu.";
const statusOf = ({ status }: CardApproval) => (status === "pending" ? "cancelled" : status);

function nextOf(approval: CardApproval): string {
  const status = statusOf(approval);
  if (status === "rejected" && !approval.customerId) return approval.isQuestion ? MISSION_SKIPPED : MISSION_REJECTED;
  return (approval.isQuestion ? QUESTION_NEXT : NEXT)[status];
}

type Props = { approval: CardApproval; ownerName: string; isFresh: boolean; headingRef: RefObject<HTMLHeadingElement | null> };

// Keputusan terakhir, dengan cap pemiliknya. Pertanyaan dan kartu yang tidak sempat diputuskan tidak dicap.
export function DecidedCard({ approval, ownerName, isFresh, headingRef }: Props) {
  const status = statusOf(approval);
  const isStamped = !approval.isQuestion && status !== "expired" && status !== "cancelled";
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

export const EarlierDecisions = ({ approvals }: { approvals: CardApproval[] }) => (
  <details className="mt-3 text-sm">
    <summary className="min-h-11 cursor-pointer content-center font-semibold">Diputuskan sebelumnya</summary>
    <ul className="grid gap-3 pb-2">
      {approvals.map((approval) => (
        <li key={approval.id}>
          <p className="font-semibold">
            {approval.decidedAt} {(approval.isQuestion ? QUESTION_LABEL : LABEL)[statusOf(approval)]}: {approval.card.title}
          </p>
          <Verdict {...approval} />
        </li>
      ))}
    </ul>
  </details>
);

const Verdict = (approval: CardApproval) => (
  <div className="text-sm text-tinta-2">
    {approval.change && <p className="mt-1">{approval.isQuestion ? `Jawabanmu: ${approval.change}` : `Kamu mengubahnya jadi ${approval.change}.`}</p>}
    {approval.note && <p className="mt-1">Alasanmu: {approval.note}</p>}
    <p className="mt-1">{approval.outcome?.text ?? nextOf(approval)}</p>
  </div>
);
