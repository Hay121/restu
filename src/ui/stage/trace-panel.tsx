"use client";

import { Bot, Check, Circle, CircleDot, Hourglass, ShieldX, SkipForward, Stamp, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import { formatClock, formatDuration } from "@/lib/time";

const STATUS: Record<Trace["status"], string> = {
  queued: "Menunggu giliran",
  running: "Berjalan",
  waiting_approval: "Menunggu restu",
  completed: "Selesai",
  failed: "Gagal",
  cancelled: "Dihentikan",
};

// Jejak: apa yang dilakukan agen, alasannya, dan keputusan mesin kebijakan untuk tiap langkah.
export function TracePanel({ runs, isLoading }: { runs: Trace[]; isLoading: boolean }) {
  const [isTechnical, setTechnical] = useState(false);
  const [latest, ...earlier] = runs;
  const panel = useFollowedPanel(latest?.id, latest?.events.length ?? 0);
  return (
    <section
      aria-label="Jejak"
      className="flex h-full flex-col overflow-hidden rounded-l bg-jejak-latar text-jejak-teks **:focus-visible:outline-jejak-teks"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 pt-2">
        <h2 className="text-lg font-bold">Jejak</h2>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-agen-lembut" checked={isTechnical} onChange={(event) => setTechnical(event.target.checked)} />
          Tampilan teknis
        </label>
      </div>

      <div ref={panel} className="panel-gulung relative min-h-0 flex-1 px-4 pb-4" tabIndex={0} role="group" aria-label="Langkah agen">
        {latest ? (
          <Run {...latest} isTechnical={isTechnical} />
        ) : (
          <p className="mt-1 text-jejak-redup">
            {isLoading ? "Membuka Jejak…" : "Belum ada yang dikerjakan. Langkah agen muncul di sini begitu ada pesan masuk."}
          </p>
        )}
        {earlier.map((run) => (
          <details key={run.id} className="mt-4 border-t border-jejak-redup/40 pt-2">
            <summary className="min-h-11 cursor-pointer content-center text-sm text-jejak-redup">
              Pukul {formatClock(new Date(run.startedAt))}: {run.goal}, {STATUS[run.status].toLowerCase()}
            </summary>
            <Run {...run} isTechnical={isTechnical} />
          </details>
        ))}
      </div>
    </section>
  );
}

const NEAR_END_PX = 64; // Isi di atasnya bisa menyusut satu atau dua baris, dan peramban ikut menggeser gulungannya.

// Panel mengikuti langkah terbaru selama ujung run itu masih di layar. Pengunjung yang sedang membaca bagian lain tidak
// ditarik. Yang digulung panelnya, bukan halaman.
function useFollowedPanel(runId: string | undefined, stepCount: number) {
  const panel = useRef<HTMLDivElement>(null);
  const seen = useRef({ runId, end: Infinity, bottom: 0 }); // Isi yang sudah ada saat halaman dibuka tidak digulung.
  useEffect(() => {
    const box = panel.current;
    const newestRun = box?.firstElementChild as HTMLElement | null | undefined;
    if (!box || !newestRun) return;
    const isNew = runId !== seen.current.runId;
    const wasAtEnd = box.scrollTop > seen.current.end - NEAR_END_PX && box.scrollTop < seen.current.bottom;
    const bottom = newestRun.offsetTop + newestRun.offsetHeight + parseFloat(getComputedStyle(box).paddingBottom);
    const end = isNew ? 0 : Math.max(0, bottom - box.clientHeight);
    if (isNew || wasAtEnd) box.scrollTop = end;
    seen.current = { runId, end, bottom };
  }, [runId, stepCount]);
  return panel;
}

function Run({ goal, status, error, plan, events, mandateVersion, startedAt, finishedAt, models, tokens, isTechnical }: Trace & { isTechnical: boolean }) {
  const facts = [
    ["Status", STATUS[status]],
    ["Sebab", error],
    ["Pemicu", "Pesan pelanggan"],
    ["Durasi", finishedAt && formatDuration(Date.parse(finishedAt) - Date.parse(startedAt))],
    ["Model", models.map((model) => (model === "naskah" ? "naskah, bukan AI" : model)).join(", ")],
    ["Token", tokens > 0 && tokens.toLocaleString("id-ID")],
    ["Batas Kuasa", `versi ${mandateVersion}`],
  ].filter(([, value]) => value);
  return (
    <div className="mt-1">
      <h3 className="font-semibold">{goal}</h3>
      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {facts.map(([name, value]) => (
          <div key={name as string} className="flex gap-1.5">
            <dt className="text-jejak-redup">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {plan.length > 0 && <Plan steps={plan} />}
      <ol className="mt-4 grid gap-4">
        {events.map((event) =>
          event.kind === "note" ? (
            <li key={event.id} className="text-sm text-jejak-redup">
              {event.text}
            </li>
          ) : (
            <ToolCard key={event.id} {...event} isRunOver={finishedAt !== null} isTechnical={isTechnical} />
          ),
        )}
      </ol>
    </div>
  );
}

const PLAN_LOOK = {
  done: { icon: Check, label: "selesai" },
  in_progress: { icon: CircleDot, label: "sedang dikerjakan" },
  pending: { icon: Circle, label: "menunggu" },
  skipped: { icon: SkipForward, label: "dilewati" },
  failed: { icon: X, label: "gagal" },
};

function Plan({ steps }: { steps: Trace["plan"] }) {
  return (
    <ol aria-label="Rencana" className="mt-3 grid gap-1 rounded-m border border-jejak-redup/40 p-3 text-sm">
      {steps.map(({ title, status }, index) => {
        const { icon: Icon, label } = PLAN_LOOK[status];
        return (
          <li key={index} className={`flex items-start gap-2 ${status === "pending" ? "text-jejak-redup" : ""}`}>
            <Icon size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" role="img" aria-label={label} />
            {title}
          </li>
        );
      })}
    </ol>
  );
}

type Decision = NonNullable<ToolEvent["decision"]>;
type Approval = NonNullable<ToolEvent["approval"]>;
type Look = { label: string; icon: LucideIcon; badge: string; rail: string };

// Warna, ikon, dan kata untuk siapa yang memegang kendali (PRD §7.3).
const waiting: Look = { label: "Perlu restu", icon: Hourglass, badge: "bg-tunggu-lembut text-tunggu", rail: "border-tunggu-isi" };
const blessed: Look = { label: "Direstui", icon: Stamp, badge: "bg-restu-lembut text-restu", rail: "border-restu" };
const refused = (label: string): Look => ({ label, icon: ShieldX, badge: "bg-tolak-lembut text-tolak", rail: "border-tolak" });
const undecided = (label: string): Look => ({ label, icon: Hourglass, badge: "bg-manual-lembut text-manual", rail: "border-manual" });
const LOOK: Record<Decision["kind"] | Approval["status"], Look> = {
  ALLOW: { label: "Otomatis", icon: Bot, badge: "bg-agen-lembut text-agen", rail: "border-agen" },
  REQUIRE_APPROVAL: waiting,
  DENY: refused("Dilarang aturan"),
  pending: waiting,
  approved: blessed,
  edited_approved: blessed,
  rejected: refused("Ditolak"),
  expired: undecided("Kedaluwarsa"),
  cancelled: undecided("Dibatalkan"),
};

// Kartu dari ask_owner: yang diputuskan jawabannya, bukan izinnya.
const QUESTION_LABEL: Partial<Record<Approval["status"], string>> = { pending: "Perlu jawaban", approved: "Dijawab", rejected: "Dilewati" };
const lookOf = ({ status, isQuestion }: Approval): Look => ({ ...LOOK[status], ...(isQuestion && QUESTION_LABEL[status] && { label: QUESTION_LABEL[status] }) });

function verdictOf({ status, isQuestion, time, change, note }: Approval): string | null {
  if (isQuestion && status === "approved") return `Jawaban pemilik pukul ${time}: ${change}`;
  if (isQuestion && status === "rejected") return `Dilewati pemilik pukul ${time}.`;
  switch (status) {
    case "approved":
      return `Disetujui pemilik pukul ${time}.`;
    case "edited_approved":
      return `Disetujui pemilik pukul ${time}, diubah jadi ${change}.`;
    case "rejected":
      return `Ditolak pemilik pukul ${time}${note ? `: ${note}` : "."}`;
    case "expired":
      return `Tidak dijawab sampai pukul ${time}.`;
    default:
      return null;
  }
}

type ToolCardProps = ToolEvent & { isRunOver: boolean; isTechnical: boolean };

function ToolCard({ label, sentence, reason, decision, approval, state, problem, source, isSimulated, durationMs, isRunOver, isTechnical, ...raw }: ToolCardProps) {
  // Larangan aturan berlaku juga atas aksi yang sudah disetujui, jadi lencananya yang menang.
  const look = decision?.kind === "DENY" ? LOOK.DENY : approval ? lookOf(approval) : decision && LOOK[decision.kind];
  const limit = decision && decision.kind !== "ALLOW" ? decision.reason : null;
  const verdict = approval && verdictOf(approval);
  const isApproved = approval?.status === "approved" || approval?.status === "edited_approved";
  // Isian yang salah dijelaskan untuk model, bukan untuk pemilik. Rinciannya tetap ada di tampilan teknis.
  const failure = problem?.code === "INVALID_ARGS" ? "isiannya salah dan dikembalikan ke AI untuk diperbaiki." : problem?.message;
  return (
    <li className={`min-w-0 border-l-4 pl-3 ${look?.rail ?? "border-jejak-redup"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className="font-semibold">{label}</h4>
        {look && (
          <span className={`inline-flex items-center gap-1 rounded-s px-2 py-0.5 text-xs font-semibold ${look.badge}`}>
            <look.icon size={16} strokeWidth={1.75} aria-hidden /> {look.label}
          </span>
        )}
      </div>
      <p className="mt-0.5">{sentence}</p>
      {reason && <p className="mt-0.5 text-sm text-jejak-redup">{reason}</p>}
      {limit && <p className="mt-1 text-sm">{limit}</p>}
      {verdict && <p className="mt-1 text-sm">{verdict}</p>}
      {failure && (!limit || (isApproved && decision?.kind !== "DENY")) && <p className="mt-1 text-sm">Tidak berhasil: {failure}</p>}
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-jejak-redup">
        {source && <span>{isSimulated ? `${source}, simulasi` : source}</span>}
        {state !== "running" && durationMs !== null && <span>{formatDuration(durationMs)}</span>}
        {state === "running" && <span>{isRunOver ? "tidak dikerjakan" : approval?.status === "pending" ? "menunggu pemilik" : "sedang berjalan"}</span>}
      </p>
      {isTechnical && <Technical name={raw.name} decision={decision} args={raw.args} result={raw.output ?? problem} />}
    </li>
  );
}

function Technical({ name, decision, args, result }: { name: string; decision: ToolEvent["decision"]; args: unknown; result: unknown }) {
  return (
    <div className="mt-2 rounded-s border border-jejak-redup/40 p-3 font-mono text-[0.8125rem] leading-normal wrap-anywhere">
      <p>
        {name} {decision && <span className="text-jejak-redup">aturan {decision.ruleId}, Batas Kuasa versi {decision.mandateVersion}</span>}
      </p>
      <pre className="mt-2 whitespace-pre-wrap">{JSON.stringify(args, null, 2)}</pre>
      {result != null && <pre className="mt-2 border-t border-jejak-redup/40 pt-2 whitespace-pre-wrap">{JSON.stringify(result, null, 2)}</pre>}
    </div>
  );
}
