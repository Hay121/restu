import { Hourglass, type LucideIcon } from "lucide-react";
import type { ToolEvent } from "@/agent/trace/read";
import { CONTROL, type Control } from "@/ui/control";

type Decision = NonNullable<ToolEvent["decision"]>;
type Approval = NonNullable<ToolEvent["approval"]>;
export type Look = { control: Control; label: string; icon: LucideIcon };

// Ikon, kata, dan warna untuk siapa yang memegang kendali (PRD §7.3). Warnanya mengikuti kendalinya di src/ui/control.tsx.
const look = (control: Control, label = CONTROL[control].label): Look => ({ control, label, icon: CONTROL[control].icon });
const undecided = (label: string): Look => ({ ...look("manual", label), icon: Hourglass }); // Tidak ada orang yang memutuskannya.
const LOOK: Record<Decision["kind"] | Approval["status"], Look> = {
  ALLOW: look("auto"),
  REQUIRE_APPROVAL: look("ask"),
  DENY: look("deny", "Dilarang aturan"),
  pending: look("ask"),
  approved: look("blessed"),
  edited_approved: look("blessed"),
  rejected: look("deny", "Ditolak"),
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

// Kendali yang ditemui satu pekerjaan, masing-masing sekali. Yang otomatis tidak disebut, dan yang masih menunggu paling dulu.
export function looksOf(calls: Call[]): Look[] {
  const looks = calls.flatMap((call) => lookOf(call) ?? []).filter(({ control }) => control !== "auto");
  const known = looks.filter((look, index) => looks.findIndex(({ label }) => label === look.label) === index);
  return known.sort((one, other) => Number(other.control === "ask") - Number(one.control === "ask"));
}

// Hanya yang menunggu manusia yang diberi warna penuh, jadi itu yang terlihat lebih dulu.
export const ControlBadge = ({ control, label, icon: Icon }: Look) => (
  <span className={`inline-flex items-center gap-1.5 text-sm font-bold ${control === "ask" ? `rounded-s px-2 py-0.5 ${CONTROL.ask.fill}` : CONTROL[control].text}`}>
    <Icon size={18} strokeWidth={2} className="shrink-0" aria-hidden /> {label}
  </span>
);
