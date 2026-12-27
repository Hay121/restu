import { TriangleAlert } from "lucide-react";
import { Unbroken } from "@/ui/unbroken";
import type { CardApproval } from "./card-frame";

type Status = Exclude<CardApproval["status"], "pending">;
type Decided = Pick<CardApproval, "status" | "customerId" | "isQuestion" | "isProposal" | "change" | "note" | "outcome"> & { asked?: string | null }; // Rekaman Mode Tur dibuat sebelum ada asked.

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
  cancelled: "Dibatalkan sebelum diputuskan, jadi tidak ada yang dikerjakan.",
};
const QUESTION_LABEL: Texts = { ...LABEL, approved: "Dijawab", rejected: "Dilewati" };
const QUESTION_NEXT: Texts = {
  ...NEXT,
  approved: "Restu melanjutkan dengan jawabanmu.",
  rejected: "Dilewati. Restu membalas pelanggan tanpa jawabanmu.",
  expired: "Waktu habis sebelum kamu menjawab.",
};
// Usulan Naik Kepercayaan langsung berlaku, dan tidak ada yang menunggunya.
const PROPOSAL_NEXT: Texts = {
  ...NEXT,
  approved: "Batas baru berlaku mulai permintaan berikutnya.",
  rejected: "Batasnya tetap, dan hitungannya mulai lagi dari nol.",
  expired: "Waktu habis, jadi batasnya tetap.",
};
// Di misi tidak ada pelanggan yang sedang menunggu balasan.
const MISSION_REJECTED = "Ditolak. Restu melanjutkan misimu tanpa aksi ini.";
const MISSION_SKIPPED = "Dilewati. Restu melanjutkan misimu tanpa jawabanmu.";
const statusOf = ({ status }: Decided) => (status === "pending" ? "cancelled" : status);
export const labelOf = (approval: Decided) => (approval.isQuestion ? QUESTION_LABEL : LABEL)[statusOf(approval)];

function nextOf(approval: Decided): string {
  const status = statusOf(approval);
  if (approval.isProposal) return PROPOSAL_NEXT[status];
  if (status === "rejected" && !approval.customerId) return approval.isQuestion ? MISSION_SKIPPED : MISSION_REJECTED;
  return (approval.isQuestion ? QUESTION_NEXT : NEXT)[status];
}

// Yang dicap hanya izin yang benar-benar diputuskan pemilik, bukan pertanyaan atau kartu yang tidak sempat diputuskan.
export const isStamped = (approval: Decided) => !approval.isQuestion && ["approved", "edited_approved", "rejected"].includes(approval.status);

// isLarge: di kartu yang baru diputuskan, akibatnya yang perlu terbaca dulu.
export const Verdict = ({ isLarge = false, ...approval }: Decided & { isLarge?: boolean }) => (
  <div className={isLarge ? "" : "text-sm text-tinta-2"}>
    {approval.change && <p className="mt-1">{approval.isQuestion ? `Jawabanmu: ${approval.change}` : `Kamu mengubahnya${approval.asked ? ` dari ${approval.asked}` : ""} jadi ${approval.change}.`}</p>}
    {approval.note && <p className="mt-1">Alasanmu: {approval.note}</p>}
    {approval.outcome?.isDone === false ? (
      <p className={`mt-2 flex items-start gap-2 rounded-s bg-tunggu-lembut px-3 py-2 font-bold text-tinta ${isLarge ? "text-base leading-snug" : ""}`}>
        <TriangleAlert size={20} strokeWidth={2} className="shrink-0" aria-hidden /> <span>{approval.outcome.text}</span>
      </p>
    ) : (
      <p className={`mt-1 ${isLarge ? "text-lg leading-snug font-bold" : ""}`}>
        <Unbroken text={approval.outcome?.text ?? nextOf(approval)} />
      </p>
    )}
  </div>
);
