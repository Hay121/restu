import { ChevronDown } from "lucide-react";
import { createElement } from "react";
import { CONTROL } from "@/ui/control";
import { TypingDots } from "@/ui/typing-dots";
import { Unbroken } from "@/ui/unbroken";
import { inPlainWords } from "./for-owner";
import { ControlBadge } from "./look";
import { outcomeOf, type StepProps } from "./step";
import { Technical } from "./technical";
import { iconOf } from "./tool-icon";

const INDENT = "pr-2.5 pl-[2.5rem] text-sm wrap-anywhere"; // Lurus dengan kalimatnya, melewati ikonnya.

// Satu langkah sebagai satu baris: yang dikerjakan, dan siapa yang mengizinkan. Alasan dan rincian teknisnya terbuka saat barisnya
// ditekan. Yang berhenti, ditolak, atau gagal selalu tertulis, karena itu yang harus terbaca tanpa menekan apa pun.
export function BriefStep({ step, look, isFirst, isRunOver, isRefused = false, delayMs }: StepProps) {
  const { name, sentence, unsent, reason, state, output, problem, isSimulated } = step;
  const { isWaiting, isOpen, limit, verdict, failure } = outcomeOf(step, isRunOver);
  const isSkipped = state === "running" && isRunOver;
  const paper = isOpen ? "bg-kertas" : "";
  return (
    <li data-denied={isRefused ? "" : undefined} className={`border-l-[5px] ${look ? CONTROL[look.control].rail : isOpen ? CONTROL.auto.rail : "border-garis-kuat"} ${isFirst ? "not-first:mt-2.5" : ""}`}>
      {look && isFirst && (
        <div className="py-0.5 pl-3">
          <ControlBadge {...look} />
        </div>
      )}
      <details className={`group ${paper}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 py-1.5 pr-2 pl-3 -outline-offset-3 hover:bg-arsip-tua [&::-webkit-details-marker]:hidden">
          {createElement(iconOf(name), { size: 18, strokeWidth: 2, className: "shrink-0", "aria-hidden": true })}
          <span style={{ animationDelay: `${delayMs ?? 0}ms` }} className={`line-clamp-2 min-w-0 grow text-[0.9375rem] leading-snug font-semibold wrap-anywhere group-open:line-clamp-none ${delayMs === undefined ? "" : "motion-safe:animate-cetak"}`}>
            <Unbroken text={sentence} />
            {isSimulated && <span className="text-xs font-medium whitespace-nowrap text-arsip-teks"> (simulasi)</span>}
          </span>
          <ChevronDown size={16} strokeWidth={2.2} className="shrink-0 text-arsip-teks group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
        </summary>
        <div className={`${INDENT} pb-3`}>
          {unsent && <p className="mb-1 whitespace-pre-line">Isinya: “{unsent}”</p>}
          {reason && <p>Alasan Restu: {inPlainWords(reason)}</p>}
          <Technical {...step} result={output ?? problem} />
        </div>
      </details>
      {(limit || verdict || failure || isOpen || isSkipped) && (
        <div className={`${INDENT} -mt-1 grid gap-1 pb-2.5 ${paper}`}>
          {limit && (
            <p className="font-semibold">
              <span className={look?.control === "deny" ? CONTROL.deny.text : ""}>Aturan toko:</span> {limit}
            </p>
          )}
          {verdict && <p className="font-bold">{verdict}</p>}
          {failure && <p className="font-semibold">{failure}</p>}
          {isWaiting && isOpen && <p className="font-semibold text-tunggu">Restu berhenti di sini, menunggu {step.approval?.isQuestion ? "jawabanmu" : "keputusanmu"}.</p>}
          {!isWaiting && isOpen && (
            <p className="flex items-center gap-2 text-tinta-2">
              Sedang berjalan <TypingDots />
            </p>
          )}
          {isSkipped && <p>Langkah ini tidak dikerjakan.</p>}
        </div>
      )}
    </li>
  );
}
