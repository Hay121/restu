import type { ToolEvent } from "@/agent/trace/read";
import { formatSheetTime } from "@/lib/time";
import { jsonLines } from "./print-json";

type Props = Pick<ToolEvent, "name" | "at" | "source" | "isSimulated" | "decision" | "args" | "durationMs"> & { result: unknown };

// Yang sebenarnya dipanggil: nama alatnya, aturan yang memutuskan, isiannya, dan jawabannya.
export function Technical({ name, at, source, isSimulated, decision, args, durationMs, result }: Props) {
  const facts = [
    ["Aturan", decision && `${decision.ruleId} versi ${decision.mandateVersion}`],
    ["Layanan", source && `${source}${isSimulated ? ", simulasi" : ""}`],
    ["Mulai", formatSheetTime(new Date(at)).slice(11).replaceAll(":", ".")],
    ["Durasi", durationMs !== null && `${durationMs.toLocaleString("id-ID")} ms`],
  ].filter(([, value]) => value);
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
      <div className="mt-1.5 -ml-7 grid grid-cols-1 gap-1 border-t border-dashed border-arsip-teks/50 pt-1.5 @xl:ml-0">
        <Data title="Argumen" value={args} />
        {result != null && <Data title="Hasil" value={result} />}
      </div>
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
