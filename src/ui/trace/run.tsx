import type { Trace } from "@/agent/trace/read";
import { formatDuration } from "@/lib/time";
import { ToolCard } from "./tool-card";

export const RUN_STATUS: Record<Trace["status"], string> = {
  queued: "Menunggu giliran",
  running: "Berjalan",
  waiting_approval: "Menunggu restu",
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

// Kepala Jejak: sebabnya dimulai, akhirnya, dan biayanya.
// time menggantikan durasinya di konsol, karena run yang dibuka di sana bisa dari kemarin.
export function RunFacts({ time, trigger, status, error, mandateVersion, startedAt, finishedAt, models, tokens }: Trace & { time?: string }) {
  const facts = [
    ["Status", RUN_STATUS[status]],
    ["Sebab", error],
    ["Pemicu", TRIGGER[trigger]],
    ["Waktu", time],
    ["Durasi", !time && finishedAt && formatDuration(Date.parse(finishedAt) - Date.parse(startedAt))],
    ["Model", models.map((model) => (model === "naskah" ? "naskah, bukan AI" : model)).join(", ")],
    ["Token", tokens > 0 && tokens.toLocaleString("id-ID")],
    ["Batas Kuasa", `versi ${mandateVersion}`],
  ].filter(([, value]) => value);
  return (
    <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {facts.map(([name, value]) => (
        <div key={name as string}>
          <dt className="mr-0.5 inline text-tinta-pudar">{name}</dt> <dd className="inline">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Garis waktu langkah agen.
export const RunSteps = ({ events, finishedAt, isTechnical }: Pick<Trace, "events" | "finishedAt"> & { isTechnical: boolean }) => (
  <ol className="mt-4 grid grid-cols-1 gap-4">
    {events.map((event) =>
      event.kind === "note" ? (
        <li key={event.id} className="text-sm text-tinta-pudar">
          {event.text}
        </li>
      ) : (
        <ToolCard key={event.id} {...event} isRunOver={finishedAt !== null} isTechnical={isTechnical} />
      ),
    )}
  </ol>
);
