import type { StageView } from "@/agent/trace/stage";
import { Plan } from "@/ui/trace/plan";

// Surat perintah pemilik yang sedang dikerjakan, dengan rencananya yang mencentang diri. Sesudah selesai, kabarnya yang
// bercerita.
export const MissionOrder = ({ goal, status, plan }: StageView["runs"][number]) => (
  <div data-kartu className="bg-kertas px-5 pt-4 pb-5 shadow-kertas motion-safe:animate-taruh @max-3xs:px-3">
    <h3 className="text-lg leading-snug font-extrabold wrap-anywhere">{goal}</h3>
    {plan.length > 0 && <Plan steps={plan} isWaiting={status === "waiting_approval"} className="mt-3 border-t-[1.5px] border-garis pt-3 text-sm" />}
  </div>
);
