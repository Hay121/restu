import type { RunRow } from "@/agent/trace/runs";
import { formatMoment, formatSpan } from "@/lib/time";
import { ControlBadge, lookOf, type Look } from "@/ui/trace/look";
import { RUN_STATUS, TRIGGER } from "@/ui/trace/run";
import { ConsoleLink } from "./link";

// Satu baris per pekerjaan agen. Lencananya hanya untuk yang melewati pemilik atau dihentikan aturan; yang tanpa lencana
// dikerjakan Restu sendiri.
export const RunList = ({ runs, now }: { runs: RunRow[]; now: Date }) => (
  <ul className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
    {runs.map((run) => (
      <li key={run.id}>
        <ConsoleLink href={`/jejak/${run.id}`} className="group flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <span className="min-w-0 grow basis-72">
            <span className="block font-semibold underline-offset-4 group-hover:underline">{run.goal}</span>
            <span className="text-sm text-tinta-2">
              {TRIGGER[run.trigger]}, {formatMoment(run.startedAt, now)}. <span className={run.status === "failed" ? "font-semibold text-tinta" : ""}>{endingOf(run)}</span>
            </span>
          </span>
          {looksOf(run).map((look) => (
            <ControlBadge key={look.label} {...look} />
          ))}
        </ConsoleLink>
      </li>
    ))}
  </ul>
);

// Akhir run dalam satu kalimat, misalnya "Selesai dalam 4,0 detik."
export function endingOf({ status, error, startedAt, finishedAt }: Pick<RunRow, "status" | "error" | "startedAt" | "finishedAt">): string {
  if (!finishedAt) return `${RUN_STATUS[status]}.`;
  const span = formatSpan(finishedAt.getTime() - startedAt.getTime());
  return `${RUN_STATUS[status]} ${status === "completed" ? "dalam" : "setelah"} ${span}${error ? ` karena ${error}` : ""}.`;
}

function looksOf({ approvals, isDenied }: RunRow): Look[] {
  const looks = approvals.map((approval) => lookOf({ decision: null, approval }));
  if (isDenied) looks.push(lookOf({ decision: { kind: "DENY" }, approval: null }));
  return looks.flatMap((look, index) => (look && looks.findIndex((other) => other?.label === look.label) === index ? [look] : []));
}
