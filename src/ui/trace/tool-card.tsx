import type { ToolEvent } from "@/agent/trace/read";
import { formatDuration } from "@/lib/time";
import { ControlBadge, lookOf } from "./look";

type Approval = NonNullable<ToolEvent["approval"]>;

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

type Props = ToolEvent & { isRunOver: boolean; isTechnical: boolean };

// Satu langkah agen di Jejak: yang dikerjakan, alasannya, siapa yang mengizinkan, dan hasilnya.
export function ToolCard({ label, sentence, unsent, reason, decision, approval, state, problem, source, isSimulated, durationMs, isRunOver, isTechnical, ...raw }: Props) {
  const look = lookOf({ decision, approval });
  const limit = decision && decision.kind !== "ALLOW" ? decision.reason : null;
  const verdict = approval && verdictOf(approval);
  const isApproved = approval?.status === "approved" || approval?.status === "edited_approved";
  // Isian yang salah dijelaskan untuk model, bukan untuk pemilik. Rinciannya tetap ada di tampilan teknis.
  const failure = problem?.code === "INVALID_ARGS" ? "isiannya salah dan dikembalikan ke AI untuk diperbaiki." : problem?.message;
  return (
    <li className={`min-w-0 border-l-4 pl-3 ${look?.rail ?? "border-tinta-pudar"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className="font-semibold">{label}</h4>
        {look && <ControlBadge {...look} />}
      </div>
      <p className="mt-0.5">{sentence}</p>
      {unsent && <p className="mt-0.5 wrap-anywhere whitespace-pre-line">Isinya: “{unsent}”</p>}
      {reason && <p className="mt-0.5 text-sm text-tinta-pudar">{reason}</p>}
      {limit && <p className="mt-1 text-sm">{limit}</p>}
      {verdict && <p className="mt-1 text-sm">{verdict}</p>}
      {failure && (!limit || (isApproved && decision?.kind !== "DENY")) && <p className="mt-1 text-sm">Tidak berhasil: {failure}</p>}
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-tinta-pudar">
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
    <div className="mt-2 rounded-s border border-tinta-pudar/40 p-3 font-mono text-[0.8125rem] leading-normal wrap-anywhere">
      <p>
        {name} {decision && <span className="text-tinta-pudar">aturan {decision.ruleId}, Batas Kuasa versi {decision.mandateVersion}</span>}
      </p>
      <pre className="mt-2 whitespace-pre-wrap">{JSON.stringify(args, null, 2)}</pre>
      {result != null && <pre className="mt-2 border-t border-tinta-pudar/40 pt-2 whitespace-pre-wrap">{JSON.stringify(result, null, 2)}</pre>}
    </div>
  );
}
