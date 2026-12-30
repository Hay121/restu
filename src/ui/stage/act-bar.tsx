import { Check } from "lucide-react";
import { useState } from "react";
import type { GuideStep } from "@/domain/demo/scenarios";
import { actLabel, shortLabel } from "./story";

type Props = { acts: GuideStep[]; done: number[]; current: GuideStep | undefined; onPick: (act: GuideStep) => void; className: string };

// Cerita demonya sebagai karcis tiga sobekan. Yang sudah dimainkan tercentang, dan semuanya boleh dipilih atau diulang. Kalau
// hurufnya dibesarkan di layar ponsel, angkanya naik ke atas tulisannya.
export function ActBar({ acts, done, current, onPick, className }: Props) {
  const [doneBefore] = useState(done); // Centang yang sudah ada saat dibuka tidak dianimasikan.
  return (
    <ol aria-label="Cerita tiga babak" className={`grid auto-cols-fr grid-flow-col bg-kertas shadow-kertas ${className}`}>
      {acts.map((act, index) => {
        const isDone = done.includes(act.number);
        const isCurrent = act === current;
        return (
          <li key={act.number} className="sobekan-karcis relative">
            <button
              type="button"
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onPick(act)}
              className={`flex size-full min-h-13 cursor-pointer items-center justify-center gap-2 px-2 py-1.5 text-left leading-tight -outline-offset-3 hover:bg-air max-sm:text-sm max-[19rem]:flex-col max-[19rem]:gap-1 max-[19rem]:px-1 max-[19rem]:text-center lg:gap-2.5 ${isCurrent ? "font-extrabold shadow-[inset_0_-4px_0_var(--color-tinta)]" : "font-semibold"}`}
            >
              <span
                aria-hidden
                className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-extrabold ${isDone || isCurrent ? "bg-tinta text-kertas" : "ring-2 ring-garis-kuat ring-inset"} ${isDone && !doneBefore.includes(act.number) ? "motion-safe:animate-pesan" : ""}`}
              >
                {isDone ? <Check size={14} strokeWidth={3.4} /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className="sm:hidden">{shortLabel(act)}</span>
                <span className="max-sm:hidden">{actLabel(act)}</span>
                {isDone && <span className="sr-only">, sudah dicoba</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
