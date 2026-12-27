import { CircleCheck, Clock, Hand, Hourglass, LoaderCircle, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Trace } from "@/agent/trace/read";
import { formatSpan } from "@/lib/time";
import { CONTROL } from "@/ui/control";
import { midSentence } from "@/ui/mid-sentence";
import { keepUnits } from "@/ui/unbroken";
import { ControlBadge, looksOf } from "./look";

export const RUN_STATUS: Record<Trace["status"], string> = {
  queued: "Menunggu giliran",
  running: "Berjalan",
  waiting_approval: "Menunggu restumu",
  completed: "Selesai",
  failed: "Gagal",
  cancelled: "Dihentikan",
};

export const TRIGGER: Record<Trace["trigger"], string> = {
  customer_message: "Pesan pelanggan",
  owner_mission: "Perintahmu",
  payment_event: "Kabar pembayaran",
  shipment_event: "Kabar pengiriman",
  schedule: "Jadwal",
};

// Perintah pemilik biasanya diakhiri titik; sebagai judul titiknya dibuang.
export const titleOf = ({ goal }: Pick<Trace, "goal">) => goal.replace(/\.$/, "");

// Langkah yang sudah jadi tidak disebut masih dikerjakan.
export const tellProgress = ({ sentence, isRunning }: { sentence: string; isRunning: boolean }) => (isRunning ? sentence : `${sentence}. Restu memilih langkah berikutnya.`);

const LOOK: Record<Trace["status"], { icon: LucideIcon; tone: string }> = {
  queued: { icon: Clock, tone: "" },
  running: { icon: LoaderCircle, tone: CONTROL.auto.text },
  waiting_approval: { icon: Hourglass, tone: `rounded-s px-2 py-0.5 ${CONTROL.ask.fill}` },
  completed: { icon: CircleCheck, tone: "" },
  failed: { icon: TriangleAlert, tone: "text-tolak" },
  cancelled: { icon: Hand, tone: CONTROL.manual.text },
};

// text: kalimat yang lebih lengkap, misalnya "Gagal setelah 4,0 detik karena jatah AI habis."
export function RunStatus({ status, text = RUN_STATUS[status] }: { status: Trace["status"]; text?: string }) {
  const { icon: Icon, tone } = LOOK[status];
  return (
    <span className={`inline-flex items-start gap-1.5 font-bold ${tone}`}>
      <Icon size={18} strokeWidth={2} className={`mt-px shrink-0 ${status === "running" ? "motion-safe:animate-spin" : ""}`} aria-hidden /> <span>{text}</span>
    </span>
  );
}

type FactsProps = Pick<Trace, "status" | "error" | "trigger" | "events" | "startedAt" | "finishedAt" | "models" | "tokens" | "mandateVersion"> & {
  time?: string; // Menggantikan lamanya di konsol, karena run yang dibuka di sana bisa dari kemarin.
  isTechnical: boolean;
};

// Kepala Jejak: keadaannya, larangan dan keputusan yang ditemuinya, dan sebabnya dimulai. Kepalanya diam, jadi yang ditahan
// aturan tetap terbaca walau langkahnya sudah lewat. Mesin di baliknya hanya disebut di tampilan teknis.
export function RunFacts({ status, error, trigger, events, startedAt, finishedAt, models, tokens, mandateVersion, time, isTechnical }: FactsProps) {
  const [opening] = events;
  const looks = looksOf(events.flatMap((event) => (event.kind === "tool" ? [event] : []))).filter(({ control }) => control !== "ask"); // Yang menunggu sudah disebut statusnya.
  const span = !time && finishedAt && formatSpan(Date.parse(finishedAt) - Date.parse(startedAt));
  return (
    <dl className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm">
      <div>
        <dt className="sr-only">Status</dt>{" "}
        <dd className="flex flex-wrap items-center gap-x-1.5">
          <RunStatus status={status} />
          {span && <span>{keepUnits(status === "completed" ? `dalam ${span}` : `setelah ${span}`)}</span>}
        </dd>
      </div>
      {looks.length > 0 && (
        <div>
          <dt className="sr-only">Kendalinya</dt>{" "}
          <dd className="flex flex-wrap gap-x-3">
            {looks.map((look) => (
              <ControlBadge key={look.label} {...look} />
            ))}
          </dd>
        </div>
      )}
      {error && <Fact name="Sebab" value={error} />}
      <Fact name="Dimulai karena" value={midSentence(opening?.kind === "note" ? opening.text : TRIGGER[trigger])} />
      {time && <Fact name="Waktu" value={time} />}
      {isTechnical && (
        <>
          <Fact name="Model" value={models.map((model) => (model === "naskah" ? "naskah, bukan AI" : model)).join(", ") || "belum dipanggil"} isMono />
          <Fact name="Token" value={tokens.toLocaleString("id-ID")} isMono />
          <Fact name="Batas Kuasa" value={`versi ${mandateVersion}`} isMono />
        </>
      )}
    </dl>
  );
}

const Fact = ({ name, value, isMono = false }: { name: string; value: string; isMono?: boolean }) => (
  <div className={`min-w-0 wrap-anywhere ${isMono ? "font-mono text-[0.8125rem]" : ""}`}>
    <dt className="inline text-arsip-teks">{name}</dt> <dd className="inline font-semibold">{keepUnits(value)}</dd>
  </div>
);
