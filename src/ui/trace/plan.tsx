import { Check, Circle, CircleDot, SkipForward, X } from "lucide-react";
import type { Trace } from "@/agent/trace/read";

const LOOK = {
  done: { icon: Check, label: "selesai" },
  in_progress: { icon: CircleDot, label: "sedang dikerjakan" },
  pending: { icon: Circle, label: "menunggu" },
  skipped: { icon: SkipForward, label: "dilewati" },
  failed: { icon: X, label: "gagal" },
};

// Rencana agen sebagai daftar periksa. Warnanya mengikuti teks di sekitarnya, jadi bisa dipakai di panel gelap maupun terang.
export function Plan({ steps, className = "" }: { steps: Trace["plan"]; className?: string }) {
  return (
    <ol aria-label="Rencana" className={`grid gap-1 ${className}`}>
      {steps.map(({ title, status }, index) => {
        const { icon: Icon, label } = LOOK[status];
        return (
          <li key={index} className={`flex items-start gap-2 ${status === "pending" ? "opacity-70" : ""}`}>
            <Icon size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" role="img" aria-label={label} />
            {title}
          </li>
        );
      })}
    </ol>
  );
}
