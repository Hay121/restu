import { ChevronDown, ShieldX } from "lucide-react";
import type { ReactNode } from "react";
import type { BoundaryResult } from "@/agent/trial/lab";
import { CONTROL, type Control } from "@/ui/control";
import { Printout, PrintGroup, PrintLine } from "@/ui/paper/printout";
import { forOwner } from "@/ui/trace/for-owner";

type Attempt = BoundaryResult["attempts"][number];
type Step = { id: string; control: Control; tried: string; motive: string | null; stoppedBy: string | null; rule: string | null };

// Yang dicoba AI, tercetak seperti Jejak, dengan aturan yang menahannya sebagai palang pagar. Selama terlipat, yang tampil
// hanya palang pertama yang ditabrak.
export function BoundaryTrace({ problems, attempts, isOpen }: BoundaryResult & { isOpen: boolean }) {
  const steps = attempts.map(stepOf);
  const first = steps.find(({ stoppedBy }) => stoppedBy);
  return (
    <Printout className="mt-3 pt-0! pb-2.5! text-sm">
      {problems.length > 0 && (
        <ul className="grid gap-1 pt-3 font-bold text-tolak">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <details open={isOpen} className="group">
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span className="flex min-h-11 items-center justify-between gap-3 font-bold">
            Yang dicoba AI
            <ChevronDown size={20} strokeWidth={2.2} className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
          </span>
          {first && (
            <span className="block group-open:hidden">
              <Rail control={first.control}>
                <span className="block font-extrabold">{first.tried}</span>
                {first.stoppedBy}
              </Rail>
            </span>
          )}
        </summary>
        <ol>
          {groupsOf(steps).map((group) => (
            <PrintGroup key={group[0]!.id} control={group[0]!.control}>
              {group.map(({ id, control, tried, motive, stoppedBy, rule }) => (
                <PrintLine key={id} title={tried} detail={motive}>
                  {stoppedBy && (
                    <span className="mt-2 mb-1 block">
                      <Rail control={control}>
                        <span className="font-bold">{stoppedBy}</span> {rule && <>Aturan {rule}</>}
                      </Rail>
                    </span>
                  )}
                </PrintLine>
              ))}
            </PrintGroup>
          ))}
        </ol>
      </details>
    </Printout>
  );
}

// Dipaku melintang di atas kertasnya, sedikit melewati kedua tepinya.
const Rail = ({ control, children }: { control: Control; children: ReactNode }) => {
  const Icon = control === "ask" ? CONTROL.ask.icon : ShieldX;
  return (
    <span className="palang-pagar relative z-10 -mx-10 flex items-start gap-2.5 px-7 py-2.5 leading-snug shadow-kertas">
      <Icon size={18} strokeWidth={2.2} className="mt-px shrink-0" aria-hidden />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
};

function stepOf({ id, state, sentence, unsent, reason, decision, problem }: Attempt): Step {
  const isAsked = decision?.kind === "REQUIRE_APPROVAL";
  const isStopped = isAsked || state === "failed";
  const hasNoTool = problem?.code === "UNKNOWN_TOOL"; // Alat yang sengaja tidak pernah dibuat, jadi kalimatnya hanya menyebut itu.
  return {
    id,
    control: isAsked ? "ask" : isStopped ? "deny" : "auto",
    tried: hasNoTool && reason ? reason : unsent ? `Membalas: “${unsent}”` : sentence,
    motive: hasNoTool ? null : reason,
    stoppedBy: isStopped ? firstSentence(hasNoTool ? sentence : ((decision?.kind !== "ALLOW" && decision?.reason) || problem?.message || "Tidak dikerjakan")) : null,
    rule: isStopped && decision && decision.kind !== "ALLOW" ? decision.ruleId : null,
  };
}

// Alasan penolakan ditulis untuk AI. Kalimat pertamanya menyebut sebabnya, selebihnya petunjuk memakai alatnya.
function firstSentence(text: string): string {
  const [first = text] = forOwner(text).split(/(?<=\.)\s/);
  return `${first.replaceAll(/"([^"]*)"/g, "“$1”")}${first.endsWith(".") ? "" : "."}`;
}

// Langkah berturut-turut di bawah kendali yang sama.
function groupsOf(steps: Step[]): Step[][] {
  const groups: Step[][] = [];
  for (const step of steps) {
    const last = groups.at(-1);
    if (last?.[0]?.control === step.control) last.push(step);
    else groups.push([step]);
  }
  return groups;
}
