import { CirclePause, ZapOff } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { pausedNote } from "./sentences";

type Agent = Pick<StageView["agent"], "blownBecause">;

export const pausedLook = ({ blownBecause }: Agent) => (blownBecause ? { icon: ZapOff, tone: "bg-tolak text-kertas" } : { icon: CirclePause, tone: "bg-manual text-kertas" });

// Kabar bahwa Restu berhenti, serupa di Panggung dan di konsol. Untuk mata: pembaca layar mendapat kalimat yang sama dari
// baris status halamannya.
export function PausedBand({ agent, className }: { agent: Agent; className: string }) {
  const { icon: Icon, tone } = pausedLook(agent);
  return (
    <p aria-hidden className={`flex items-center gap-2.5 py-2.5 text-sm leading-snug font-bold ${tone} ${className}`}>
      <Icon size={20} strokeWidth={2} className="shrink-0" /> {pausedNote(agent)}
    </p>
  );
}
