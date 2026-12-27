import { ChevronRight } from "lucide-react";
import type { ToolEvent } from "@/agent/trace/read";
import { formatSheetTime } from "@/lib/time";
import { jsonLines } from "./print-json";

type Props = Pick<ToolEvent, "name" | "at" | "source" | "isSimulated" | "decision" | "args" | "durationMs" | "state"> & { result: unknown };

// Yang sebenarnya dipanggil: nama alatnya, aturan yang memutuskan, isiannya, dan jawabannya. Isian dan jawabannya bisa panjang
// sekali, jadi hanya langsung terbuka di langkah yang ditahan atau gagal.
export function Technical({ name, at, source, isSimulated, decision, args, durationMs, state, result }: Props) {
  const isDenied = decision?.kind === "DENY"; // Ditahan sebelum layanannya disentuh.
  const facts = [
    ["Aturan", decision && `${decision.ruleId} versi ${decision.mandateVersion}`],
    ["Layanan", source && `${source}${isDenied ? ", tidak dipanggil" : isSimulated ? ", simulasi" : ""}`],
    ["Mulai", formatSheetTime(new Date(at)).slice(11).replaceAll(":", ".")],
    ["Durasi", !isDenied && durationMs !== null && `${durationMs.toLocaleString("id-ID")} ms`],
  ].filter(([, value]) => value);
  const isNotable = state === "failed" || (decision !== null && decision.kind !== "ALLOW");
  return (
    <div className="mt-2 font-mono text-[0.8125rem] leading-normal wrap-anywhere">
      <p className="font-bold">{name}</p>
      <dl className="flex flex-wrap gap-x-4 text-arsip-teks">
        {facts.map(([title, value]) => (
          <div key={title as string}>
            <dt className="inline">{title}</dt> <dd className="inline text-tinta">{value}</dd>
          </div>
        ))}
      </dl>
      <details open={isNotable} className="group/data mt-1 -ml-7 @xl:ml-0">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 border-t border-dashed border-arsip-teks/50 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={16} strokeWidth={2.2} aria-hidden className="shrink-0 group-open/data:rotate-90 motion-safe:transition-transform" />
          {result != null ? "Argumen dan hasil" : "Argumen"}
        </summary>
        <div className="grid grid-cols-1 gap-1 pb-1">
          <Data title="Argumen" value={args} />
          {result != null && <Data title="Hasil" value={result} />}
        </div>
      </details>
    </div>
  );
}

const Data = ({ title, value }: { title: string; value: unknown }) => (
  <div className="@xl:grid @xl:grid-cols-[9ch_minmax(0,1fr)]">
    <p className="text-arsip-teks">{title}</p>
    <pre className="whitespace-pre-wrap">
      {jsonLines(value).map(({ depth, text }, index) => (
        <span key={index} style={{ paddingLeft: `${2 * depth + 2}ch` }} className="block -indent-[2ch]">
          {text}
        </span>
      ))}
    </pre>
  </div>
);
