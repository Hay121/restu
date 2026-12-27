import { Bot, Hourglass, ShieldX, Stamp, User, type LucideIcon } from "lucide-react";

// Siapa yang memegang kendali (PRD §7.3). Warnanya selalu bersama ikon dan katanya.
export type Control = "auto" | "ask" | "blessed" | "deny" | "manual";
type Look = { label: string; icon: LucideIcon; text: string; fill: string; rail: string };

export const CONTROL: Record<Control, Look> = {
  auto: { label: "Otomatis", icon: Bot, text: "text-agen", fill: "bg-agen text-kertas", rail: "border-agen" },
  ask: { label: "Perlu restu", icon: Hourglass, text: "text-tunggu", fill: "bg-tunggu-isi text-tinta", rail: "border-tunggu-isi" },
  blessed: { label: "Direstui", icon: Stamp, text: "text-restu", fill: "bg-restu text-kertas", rail: "border-restu" },
  deny: { label: "Dilarang", icon: ShieldX, text: "text-tolak", fill: "bg-tolak text-kertas", rail: "border-tolak" },
  manual: { label: "Manual", icon: User, text: "text-manual", fill: "bg-manual text-kertas", rail: "border-manual" },
};

type MarkProps = { control: Control; label?: string; isFilled?: boolean; className?: string };

// Ikon dan kata untuk satu kendali, di atas kertas putih atau kertas arsip. Langsung di atas meja warnanya tidak cukup
// terbaca, jadi di sana pakai isFilled.
export function ControlMark({ control, label, isFilled = false, className = "" }: MarkProps) {
  const { icon: Icon, label: name, text, fill } = CONTROL[control];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-bold ${isFilled ? `rounded-s px-2 py-0.5 ${fill}` : text} ${className}`}>
      <Icon size={17} strokeWidth={2} className="shrink-0" aria-hidden /> {label ?? name}
    </span>
  );
}
