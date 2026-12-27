import { AlarmClock, ChevronRight, ListChecks, Truck, Wallet, type LucideIcon } from "lucide-react";
import type { RunRow } from "@/agent/trace/runs";
import { formatClock, formatLongDay, formatSpan, formatStamp } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { Printout } from "@/ui/paper/printout";
import { inPlainWords } from "@/ui/trace/for-owner";
import { ControlBadge, looksOf } from "@/ui/trace/look";
import { RUN_STATUS, RunStatus, TRIGGER, titleOf } from "@/ui/trace/run";
import { Unbroken } from "@/ui/unbroken";
import { ConsoleLink } from "./link";

// Satu baris per pekerjaan Restu, di kertas sambung seperti Audit: untuk siapa, apa hasilnya, dan jam berapa. Labelnya hanya
// untuk yang melewati pemilik, dihentikan, atau belum selesai; yang tanpa label dikerjakan Restu sendiri sampai selesai.
export const RunList = ({ runs }: { runs: RunRow[] }) => (
  <Printout className="@container isolate -mx-4 mt-5 sm:mx-0">
    {byDay(runs).map(([day, rows]) => (
      // Lipatan kertasnya: pekerjaan hari lain dimulai di lembar berikutnya.
      <section key={day} className="-mx-(--jarak-tepi) border-arsip-garis px-(--jarak-tepi) not-first:mt-3 not-first:border-t-2 not-first:border-dashed not-first:pt-3">
        <h2 className="pb-2.5 text-base font-extrabold">{day}</h2>
        <ul>
          {rows.map((run) => (
            <RunLine key={run.id} {...run} />
          ))}
        </ul>
      </section>
    ))}
  </Printout>
);

function byDay(runs: RunRow[]): [string, RunRow[]][] {
  const days = new Map<string, RunRow[]>();
  for (const run of runs) {
    const day = formatLongDay(run.startedAt);
    days.set(day, [...(days.get(day) ?? []), run]);
  }
  return [...days];
}

// Urutannya dari yang paling sempit: ponsel yang hurufnya dibesarkan, ponsel biasa, lalu layar lebar.
const LINE = [
  "group relative -mx-2 grid items-center gap-x-3 gap-y-0.5 px-2 py-3 even:bg-arsip-tua hover:bg-kertas",
  "grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'nama_jam''kisah_kisah''tanda_tanda']",
  "@3xs:grid-cols-[2.75rem_minmax(0,1fr)_auto] @3xs:[grid-template-areas:'muka_nama_jam''muka_kisah_kisah''muka_tanda_tanda']",
  "@2xl:grid-cols-[2.75rem_minmax(0,1fr)_auto_4.25rem] @2xl:gap-x-4 @2xl:[grid-template-areas:'muka_nama_tanda_jam''muka_kisah_tanda_jam']",
].join(" ");

function RunLine(run: RunRow) {
  const { id, trigger, startedAt } = run;
  const story = storyOf(run), clock = formatClock(startedAt);
  const looks = looksOf([...run.approvals.map((approval) => ({ decision: null, approval })), ...(run.isDenied ? [{ decision: { kind: "DENY" as const }, approval: null }] : [])]);
  const isEnded = run.status === "completed" || (run.status === "waiting_approval" && looks.length > 0);
  return (
    <li className={LINE}>
      <span className="self-start [grid-area:muka] @max-3xs:hidden">
        <Lead {...run} />
      </span>
      <p className="self-end text-base leading-snug font-bold wrap-anywhere [grid-area:nama] only-of-type:self-center">
        <ConsoleLink href={`/jejak/${id}`} className="underline-offset-4 outline-none group-hover:underline after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3">
          {trigger === "customer_message" && <span className="sr-only">{REPLYING}</span>}
          <Unbroken text={nameOf(run)} />
        </ConsoleLink>
      </p>
      {(story || trigger !== "customer_message") && (
        <p className="line-clamp-3 max-w-prose self-start text-sm text-arsip-teks wrap-anywhere [grid-area:kisah] @2xl:line-clamp-2 @2xl:text-base">
          {trigger !== "customer_message" && <strong className="font-semibold text-tinta">{TRIGGER[trigger]}. </strong>}
          {story && <Unbroken text={story} />}
        </p>
      )}
      <span className="mt-1 flex flex-wrap gap-1.5 text-sm [grid-area:tanda] empty:hidden *:rounded-s *:bg-kertas *:px-2 *:py-0.5 *:shadow-kertas @2xl:mt-0 @2xl:justify-end">
        {!isEnded && <RunStatus status={run.status} />}
        {looks.map((look) => (
          <ControlBadge key={look.label} {...look} />
        ))}
      </span>
      <time dateTime={startedAt.toISOString()} className="flex items-center justify-end gap-1 self-start text-sm text-arsip-teks tabular-nums [grid-area:jam] @2xl:self-center">
        <span className="sr-only">{formatStamp(startedAt).replace(clock, "")}</span>
        {clock}
        <ChevronRight size={16} strokeWidth={2.4} className="shrink-0" aria-hidden />
      </time>
    </li>
  );
}

// Tujuannya ditulis kode, jadi nama pelanggannya pasti sesudah ini (src/agent/runtime/triggers.ts).
const REPLYING = "Menjawab pesan ";
const nameOf = (run: RunRow) => (run.trigger === "customer_message" ? run.goal.replace(REPLYING, "") : titleOf(run));

// Yang diminta selama menunggu, sebabnya bila berhenti, atau hasilnya. “Selesai” saja belum tentu berarti dikerjakan.
function storyOf({ status, error, summary, approvals }: RunRow): string | null {
  if (status === "waiting_approval") return approvals.find((approval) => approval.status === "pending")?.title ?? null;
  if (error) return `Berhenti karena ${error}.`;
  return summary && inPlainWords(summary);
}

const EVENT_ICON: Partial<Record<RunRow["trigger"], LucideIcon>> = { owner_mission: ListChecks, payment_event: Wallet, shipment_event: Truck, schedule: AlarmClock };

// Wajah pelanggan yang dijawab, atau gambar kejadian yang memulainya.
function Lead(run: RunRow) {
  const Icon = EVENT_ICON[run.trigger];
  if (!Icon) return <Avatar name={nameOf(run)} />;
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-kertas">
      <Icon size={21} strokeWidth={2} />
    </span>
  );
}

// Akhir run dalam satu kalimat, misalnya "Selesai dalam 4,0 detik."
export function endingOf({ status, error, startedAt, finishedAt }: Pick<RunRow, "status" | "error" | "startedAt" | "finishedAt">): string {
  if (!finishedAt) return `${RUN_STATUS[status]}.`;
  const span = formatSpan(finishedAt.getTime() - startedAt.getTime());
  return `${RUN_STATUS[status]} ${status === "completed" ? "dalam" : "setelah"} ${span}${error ? ` karena ${error}` : ""}.`;
}
