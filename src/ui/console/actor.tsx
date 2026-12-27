import { Cog, MessageCircle, type LucideIcon } from "lucide-react";
import type { Activity } from "@/domain/audit/latest";
import { CONTROL } from "@/ui/control";

type Look = { label: string; icon: LucideIcon; tone: string; rail: string };
type Deed = Pick<Activity, "actor" | "isApproved" | "action">;

const lookOf = ({ label, icon, text, rail }: (typeof CONTROL)["auto"]): Look => ({ label, icon, tone: text, rail });

// Siapa yang melakukannya. Hanya agen dan pemilik yang memakai warna kendali (PRD §7.3); pelanggan dan sistem netral.
const ACTOR: Record<Activity["actor"], Look> = {
  agent: lookOf(CONTROL.auto),
  owner: { ...lookOf(CONTROL.manual), label: "Kamu" },
  customer: { label: "Pelanggan", icon: MessageCircle, tone: "text-tinta-2", rail: "border-garis-kuat" },
  system: { label: "Sistem", icon: Cog, tone: "text-tinta-2", rail: "border-garis-kuat" },
};

// isApproved: dikerjakan agen sesudah direstui pemilik.
export const actorLook = ({ actor, isApproved, action }: Deed): Look =>
  action === "approval.requested" ? lookOf(CONTROL.ask) : isApproved ? lookOf(CONTROL.blessed) : ACTOR[actor];

export function ActorLine({ time, ...deed }: Deed & { time: string }) {
  const { label, icon: Icon, tone } = actorLook(deed);
  return (
    <p className={`flex items-center gap-1.5 text-sm font-semibold ${tone}`}>
      <Icon size={16} strokeWidth={2} className="shrink-0" aria-hidden /> {label}, {time}
    </p>
  );
}
