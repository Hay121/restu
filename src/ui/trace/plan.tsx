import { Hourglass, Minus, X } from "lucide-react";
import type { Trace } from "@/agent/trace/read";
import { Unbroken } from "@/ui/unbroken";
import { inPlainWords } from "./for-owner";

type Steps = Trace["plan"];
type Status = Steps[number]["status"];

const WORD: Record<Status, string> = { done: "selesai", in_progress: "sedang dikerjakan", pending: "belum dikerjakan", skipped: "dilewati", failed: "gagal" };

type RunStatus = Trace["status"];
type Props = { steps: Steps; runStatus: RunStatus; className?: string };

export const planSize = (steps: Steps) => `Rencananya ${steps.length} langkah`;

// Model cadangan sering menulis rencana tanpa pernah mencentangnya. Begitu pekerjaannya berhenti, kotak yang kosong terbaca
// "belum dikerjakan", padahal yang benar tidak diketahui. Jadi yang ditulis cukup langkah-langkahnya.
export const isUntold = (steps: Steps, runStatus: RunStatus) =>
  runStatus !== "queued" && runStatus !== "running" && steps.every(({ status }) => status === "pending" || status === "in_progress");

// Rencana agen sebagai daftar periksa. Warnanya mengikuti teks di sekitarnya, jadi bisa ditaruh di kertas apa pun atau
// langsung di atas meja.
export const Plan = (props: Props) => (isUntold(props.steps, props.runStatus) ? <PlainPlan {...props} /> : <Checklist {...props} />);

const PlainPlan = ({ steps, className = "" }: Props) => (
  <ol aria-label="Rencana" className={`grid list-decimal grid-cols-1 gap-1 pl-5 ${className}`}>
    {steps.map(({ title }, index) => (
      <li key={index} className="wrap-anywhere">
        <Unbroken text={inPlainWords(title)} />
      </li>
    ))}
  </ol>
);

const Checklist = ({ steps, runStatus, className = "" }: Props) => (
  <ol aria-label="Rencana" className={`grid grid-cols-1 gap-1 ${className}`}>
    {steps.map(({ title, status }, index) => (
      <li key={index} className={`flex items-start gap-2.5 ${status === "in_progress" ? "font-bold text-tinta" : ""}`}>
        <Box status={status} isWaiting={runStatus === "waiting_approval"} delayMs={(index % 3) * 90} />
        <span className="min-w-0 wrap-anywhere">
          <Unbroken text={inPlainWords(title)} />
          {(status === "skipped" || status === "failed") && <span aria-hidden> ({WORD[status]})</span>}
        </span>
      </li>
    ))}
  </ol>
);

// Kotak centang di formulir cetak. Centangnya selalu digambar dan hanya disembunyikan, supaya tergores saat statusnya
// berganti dan tidak bergerak saat halamannya baru dibuka. Dua langkah yang selesai bersamaan dicentang bergantian.
function Box({ status, isWaiting, delayMs }: { status: Status; isWaiting: boolean; delayMs: number }) {
  const isHeld = status === "in_progress" && isWaiting;
  return (
    <span
      role="img"
      aria-label={isHeld ? "menunggu restumu" : WORD[status]}
      className={`relative mt-[0.1em] grid size-[1.125rem] shrink-0 place-items-center rounded-[3px] border-[1.5px] ${isHeld ? "border-tunggu-isi bg-tunggu-isi" : "border-current"}`}
    >
      {isHeld && <Hourglass size={13} strokeWidth={2.4} aria-hidden />}
      {status === "in_progress" && !isHeld && <span className="size-2 rounded-[1px] bg-current motion-safe:animate-pulse" />}
      {status === "skipped" && <Minus size={14} strokeWidth={2.4} aria-hidden />}
      {status === "failed" && <X size={14} strokeWidth={2.4} aria-hidden />}
      <svg viewBox="0 0 24 24" aria-hidden className="absolute -top-1.5 -left-px size-[1.625rem] overflow-visible fill-none stroke-tinta">
        <path
          d="M4.500 13.500c1.800 1.500 3 3.200 4 5C11 12.500 15 7.500 21.500 3.500"
          pathLength="1"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="1 2"
          strokeDashoffset={status === "done" ? 0 : 1}
          style={{ transitionDelay: `${delayMs}ms` }}
          className={`motion-safe:transition-[stroke-dashoffset,opacity] motion-safe:duration-200 ${status === "done" ? "" : "opacity-0"}`}
        />
      </svg>
    </span>
  );
}

const SEGMENT: Record<Status, string> = { done: "bg-tinta", in_progress: "bg-tinta/45 motion-safe:animate-pulse", pending: "bg-tinta/20", skipped: "bg-tinta/45", failed: "bg-tinta/20" };

// Kemajuan rencana: satu ruas untuk tiap langkah, dengan hitungannya dalam kalimat. Hanya memakai span, supaya bisa ditaruh
// di dalam <summary>.
export const PlanBar = ({ steps, runStatus }: Props) =>
  isUntold(steps, runStatus) ? (
    <span className="block text-sm">{planSize(steps)}</span>
  ) : (
    <>
      <span aria-hidden className="flex h-2 gap-1">
        {steps.map(({ status }, index) => (
          <span key={index} className={`flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-300 ${SEGMENT[status]}`} />
        ))}
      </span>
      <span className="mt-1 block text-sm">{countOf(steps)}</span>
    </>
  );

// Run yang selesai pun bisa menyisakan langkah yang gagal, jadi tidak semuanya boleh disebut beres.
export const countFailed = (steps: Steps) => steps.filter(({ status }) => status === "failed").length;

// Misalnya "3 dari 5 langkah selesai, 1 dilewati".
function countOf(steps: Steps): string {
  const count = (asked: Status) => steps.filter(({ status }) => status === asked).length;
  const skipped = count("skipped"), failed = countFailed(steps);
  return [`${count("done")} dari ${steps.length} langkah selesai`, skipped > 0 && `${skipped} dilewati`, failed > 0 && `${failed} gagal`].filter(Boolean).join(", ");
}
