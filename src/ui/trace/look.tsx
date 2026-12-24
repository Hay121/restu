import { Bot, Hourglass, ShieldX, Stamp, type LucideIcon } from "lucide-react";
import type { ToolEvent } from "@/agent/trace/read";

type Decision = NonNullable<ToolEvent["decision"]>;
type Approval = NonNullable<ToolEvent["approval"]>;
export type Look = { label: string; icon: LucideIcon; badge: string; rail: string };

// Warna, ikon, dan kata untuk siapa yang memegang kendali (PRD §7.3).
const waiting: Look = { label: "Perlu restu", icon: Hourglass, badge: "bg-tunggu-lembut text-tunggu", rail: "border-tunggu-isi" };
const blessed: Look = { label: "Direstui", icon: Stamp, badge: "bg-restu-lembut text-restu", rail: "border-restu" };
const refused = (label: string): Look => ({ label, icon: ShieldX, badge: "bg-tolak-lembut text-tolak", rail: "border-tolak" });
const undecided = (label: string): Look => ({ label, icon: Hourglass, badge: "bg-manual-lembut text-manual", rail: "border-manual" });
const LOOK: Record<Decision["kind"] | Approval["status"], Look> = {
  ALLOW: { label: "Otomatis", icon: Bot, badge: "bg-agen-lembut text-agen", rail: "border-agen" },
  REQUIRE_APPROVAL: waiting,
  DENY: refused("Dilarang aturan"),
  pending: waiting,
  approved: blessed,
  edited_approved: blessed,
  rejected: refused("Ditolak"),
  expired: undecided("Kedaluwarsa"),
  cancelled: undecided("Dibatalkan"),
};

// Kartu dari ask_owner: yang diputuskan jawabannya, bukan izinnya.
const QUESTION_LABEL: Partial<Record<Approval["status"], string>> = { pending: "Perlu jawaban", approved: "Dijawab", rejected: "Dilewati" };

type Call = { decision: Pick<Decision, "kind"> | null; approval: Pick<Approval, "status" | "isQuestion"> | null };

// Siapa yang memegang kendali atas satu panggilan tool. null bila mesin kebijakan belum sempat ditanya.
export function lookOf({ decision, approval }: Call): Look | null {
  // Larangan aturan berlaku juga atas aksi yang sudah disetujui, jadi lencananya yang menang.
  if (decision?.kind === "DENY") return LOOK.DENY;
  if (!approval) return decision && LOOK[decision.kind];
  const questionLabel = approval.isQuestion && QUESTION_LABEL[approval.status];
  return { ...LOOK[approval.status], ...(questionLabel && { label: questionLabel }) };
}

export const ControlBadge = ({ label, icon: Icon, badge }: Look) => (
  <span className={`inline-flex items-center gap-1 rounded-s px-2 py-0.5 text-xs font-semibold ${badge}`}>
    <Icon size={16} strokeWidth={1.75} aria-hidden /> {label}
  </span>
);
