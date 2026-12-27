import { ChevronRight, type LucideIcon } from "lucide-react";
import { CONTROL } from "@/ui/control";
import { lookOf } from "@/ui/trace/look";
import type { Steps } from "./chat-turns";
import { ConsoleLink } from "./link";

type Line = { icon: LucideIcon; tone: string; labels: string[]; verdict: string | null }; // verdict null: otomatis.

// Secarik kertas Jejak di bawah balasannya: apa saja yang dikerjakan Restu untuk sampai ke sana. Yang otomatis disebut
// berurutan dalam satu baris; yang lain punya baris sendiri, dengan siapa yang memutuskannya.
export function StepStrip({ runId, steps }: Steps) {
  const lines = linesOf(steps);
  if (lines.length === 0) return null;
  return (
    <ConsoleLink
      href={`/jejak/${runId}`}
      className="group mt-1.5 ml-auto flex min-h-11 w-fit max-w-[88%] items-center gap-2 bg-arsip py-2 pr-2 pl-3 text-sm font-semibold shadow-kertas sm:max-w-[78%]"
    >
      <span className="grid min-w-0 gap-1">
        {lines.map(({ icon: Icon, tone, labels, verdict }, index) => (
          <span key={index} className={`flex items-start gap-1.5 ${tone}`}>
            <Icon size={17} strokeWidth={2} className="mt-px shrink-0" aria-hidden />
            <span className="min-w-0 underline-offset-4 group-hover:underline">
              {listOf(labels)}
              {verdict === null ? <span className="sr-only"> otomatis</span> : `: ${verdict}`}
            </span>
          </span>
        ))}
      </span>
      <ChevronRight size={18} strokeWidth={2} aria-hidden className="shrink-0 text-arsip-teks motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
      <span className="sr-only">Buka Jejaknya</span>
    </ConsoleLink>
  );
}

function linesOf(steps: Steps["steps"]): Line[] {
  const lines: Line[] = [];
  for (const step of steps) {
    const look = lookOf(step);
    if (!look) continue;
    const isAuto = step.decision?.kind === "ALLOW" && !step.approval;
    const last = lines.at(-1);
    if (isAuto && last?.verdict === null) last.labels.push(step.label);
    else lines.push({ icon: look.icon, tone: CONTROL[look.control].text, labels: [step.label], verdict: isAuto ? null : lowered(look.label) });
  }
  return lines;
}

const listOf = (labels: string[]) => [...new Set(labels)].map((label, index) => (index === 0 ? label : lowered(label))).join(", ");
const lowered = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
