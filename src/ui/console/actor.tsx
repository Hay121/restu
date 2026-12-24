import { Bot, Cog, Hourglass, MessageCircle, Stamp, User, type LucideIcon } from "lucide-react";
import type { Activity } from "@/domain/audit/latest";

type Look = { label: string; icon: LucideIcon; tone: string; rail: string };
type Deed = Pick<Activity, "actor" | "isApproved" | "action">;

// Siapa yang melakukannya. Hanya agen dan pemilik yang memakai warna kendali (PRD §7.3); pelanggan dan sistem netral.
const ACTOR: Record<Activity["actor"], Look> = {
  agent: { label: "Otomatis", icon: Bot, tone: "text-agen", rail: "border-agen" },
  owner: { label: "Kamu", icon: User, tone: "text-manual", rail: "border-manual" },
  customer: { label: "Pelanggan", icon: MessageCircle, tone: "text-tinta-2", rail: "border-garis-kuat" },
  system: { label: "Sistem", icon: Cog, tone: "text-tinta-2", rail: "border-garis-kuat" },
};
const ASKING: Look = { label: "Perlu restu", icon: Hourglass, tone: "text-tunggu", rail: "border-tunggu-isi" };
const BLESSED: Look = { label: "Direstui", icon: Stamp, tone: "text-restu", rail: "border-restu" };

// isApproved: dikerjakan agen sesudah direstui pemilik.
export const actorLook = ({ actor, isApproved, action }: Deed): Look =>
  action === "approval.requested" ? ASKING : isApproved ? BLESSED : ACTOR[actor];

export function ActorLine({ time, ...deed }: Deed & { time: string }) {
  const { label, icon: Icon, tone } = actorLook(deed);
  return (
    <p className={`flex items-center gap-1 text-xs font-semibold ${tone}`}>
      <Icon size={16} strokeWidth={1.75} className="shrink-0" aria-hidden /> {label}, {time}
    </p>
  );
}
