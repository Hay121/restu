import { Check, Circle, CircleDot, SkipForward, X } from "lucide-react";
import type { Trace } from "@/agent/trace/read";

type Steps = Trace["plan"];

const LOOK = {
  done: { icon: Check, label: "selesai" },
  in_progress: { icon: CircleDot, label: "sedang dikerjakan" },
  pending: { icon: Circle, label: "menunggu" },
  skipped: { icon: SkipForward, label: "dilewati" },
  failed: { icon: X, label: "gagal" },
};

// Rencana agen sebagai daftar periksa. Warnanya mengikuti teks di sekitarnya, jadi bisa dipakai di panel gelap maupun terang.
export function Plan({ steps, className = "" }: { steps: Steps; className?: string }) {
  return (
    <ol aria-label="Rencana" className={`grid grid-cols-1 gap-1 ${className}`}>
      {steps.map(({ title, status }, index) => {
        const { icon: Icon, label } = LOOK[status];
        return (
          <li key={index} className={`flex items-start gap-2 ${status === "pending" ? "opacity-70" : ""}`}>
            <Icon size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" role="img" aria-label={label} />
            <span className="min-w-0">{title}</span>
          </li>
        );
      })}
    </ol>
  );
}

// Kemajuan rencana: satu ruas untuk tiap langkah, dengan hitungannya dalam kalimat. Hanya memakai span, supaya bisa ditaruh
// di dalam <summary>.
export const PlanBar = ({ steps }: { steps: Steps }) => (
  <>
    <span aria-hidden className="flex h-2 gap-1">
      {steps.map(({ status }, index) => (
        <span key={index} className={`flex-1 rounded-s ${status === "done" ? "bg-tinta" : "bg-garis-kuat/50"}`} />
      ))}
    </span>
    <span className="mt-1 block text-sm text-tinta-2">{countOf(steps)}</span>
  </>
);

// Misalnya "3 dari 5 langkah selesai, 1 dilewati".
function countOf(steps: Steps): string {
  const count = (asked: Steps[number]["status"]) => steps.filter(({ status }) => status === asked).length;
  const skipped = count("skipped"), failed = count("failed");
  return [`${count("done")} dari ${steps.length} langkah selesai`, skipped > 0 && `${skipped} dilewati`, failed > 0 && `${failed} gagal`].filter(Boolean).join(", ");
}
