import { AlarmClock, ListChecks, Truck, Wallet, type LucideIcon } from "lucide-react";
import type { RunRow } from "@/agent/trace/runs";
import { formatMoment, formatSpan } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { ControlBadge, lookOf, type Look } from "@/ui/trace/look";
import { RUN_STATUS, RunStatus, TRIGGER, titleOf } from "@/ui/trace/run";
import { Unbroken } from "@/ui/unbroken";
import { Row, Rows } from "./rows";

// Satu baris per pekerjaan agen. Lencananya hanya untuk yang melewati pemilik atau dihentikan aturan; yang tanpa lencana
// dikerjakan Restu sendiri.
export const RunList = ({ runs, now }: { runs: RunRow[]; now: Date }) => (
  <Rows label="Pekerjaan Restu" className="mt-5">
    {runs.map((run) => (
      <Row
        key={run.id}
        href={`/jejak/${run.id}`}
        lead={<Lead {...run} />}
        title={titleOf(run)}
        detail={
          <>
            {/* Hasilnya disebut, karena selesai belum tentu berarti dikerjakan. */}
            {run.summary && (
              <p className="line-clamp-2 max-w-prose text-tinta wrap-anywhere">
                <Unbroken text={run.summary} />
              </p>
            )}{" "}
            <p>{`${TRIGGER[run.trigger]}, ${formatMoment(run.startedAt, now)}.`}</p>
          </>
        }
        trail={<Outcome {...run} />}
      />
    ))}
  </Rows>
);

// Keadaannya sekarang, lalu siapa yang ikut menentukan. Di tempat yang lebar keduanya punya kolom sendiri, supaya mudah
// dibandingkan.
function Outcome(run: RunRow) {
  const looks = looksOf(run);
  // Satu pekerjaan bisa meminta beberapa restu. Selama menunggu, keadaannya kartu yang masih terbuka, bukan yang sudah diputuskan.
  const asked = run.status === "waiting_approval" ? looks.find(({ control }) => control === "ask") : undefined;
  const marks = looks.filter((look) => look !== asked).map((look) => <ControlBadge key={look.label} {...look} />);
  const state = asked ? <ControlBadge {...asked} /> : run.status === "completed" ? endingOf(run) : <RunStatus status={run.status} text={endingOf(run)} />;
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm @4xl:grid @4xl:w-88 @4xl:grid-cols-[11.5rem_minmax(0,1fr)] @6xl:w-128 @6xl:grid-cols-[16rem_minmax(0,1fr)]">
      <span>{state}</span> <span className="flex flex-wrap gap-x-4 gap-y-1 empty:hidden">{marks}</span>
    </span>
  );
}

const EVENT_ICON: Partial<Record<RunRow["trigger"], LucideIcon>> = { owner_mission: ListChecks, payment_event: Wallet, shipment_event: Truck, schedule: AlarmClock };

// Wajah pelanggan yang dijawab, atau gambar kejadian yang memulainya. Tujuannya ditulis kode, jadi namanya pasti sesudah
// "Menjawab pesan" (src/agent/runtime/triggers.ts).
function Lead({ trigger, goal }: RunRow) {
  const Icon = EVENT_ICON[trigger];
  if (!Icon) return <Avatar name={goal.replace("Menjawab pesan ", "")} />;
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-arsip">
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

function looksOf({ approvals, isDenied }: RunRow): Look[] {
  const looks = approvals.map((approval) => lookOf({ decision: null, approval }));
  if (isDenied) looks.push(lookOf({ decision: { kind: "DENY" }, approval: null }));
  return looks.flatMap((look, index) => (look && looks.findIndex((other) => other?.label === look.label) === index ? [look] : []));
}
