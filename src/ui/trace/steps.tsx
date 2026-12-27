import type { Trace } from "@/agent/trace/read";
import { Prose } from "@/ui/prose";
import { TypingDots } from "@/ui/typing-dots";
import { lookOf } from "./look";
import { refusedIn } from "./refused";
import { StepLine } from "./step";
import { lineKey } from "./use-printing";

type Props = Pick<Trace, "id" | "events" | "status" | "finishedAt" | "summary"> & { isTechnical: boolean; delays?: Record<string, number> }; // delays: dari usePrinting.

// Yang dikerjakan agen, berurutan, lalu hasilnya. Langkah berturut-turut di bawah kendali yang sama cukup disebut kendalinya
// sekali. Pembaruan rencana hanya tampil di tampilan teknis, karena daftar centangnya sudah menceritakannya.
export function RunSteps({ id, events, status, finishedAt, summary, isTechnical, delays = {} }: Props) {
  const [opening, ...rest] = events; // Catatan pembukanya sudah ditulis sebagai pemicu di kepala Jejak.
  const lines = (opening?.kind === "note" ? rest : events).filter((event) => event.id !== "hasil" && (isTechnical || event.kind === "note" || event.name !== "update_plan"));
  const looks = lines.map((line) => (line.kind === "tool" ? lookOf(line) : undefined));
  const refused = finishedAt === null ? undefined : refusedIn(events.filter((event) => event.kind === "tool"));
  const isThinking = status === "running" && !events.some((event) => event.kind === "tool" && event.state === "running");
  return (
    <>
      <ol className="-mx-2">
        {lines.map((line, index) =>
          line.kind === "tool" ? (
            <StepLine
              key={line.id}
              step={line}
              look={looks[index] ?? null}
              isFirst={looks[index]?.label !== looks[index - 1]?.label}
              isStriped={index % 2 === 0}
              isRunOver={finishedAt !== null}
              isRefused={line === refused}
              isTechnical={isTechnical}
              delayMs={delays[lineKey(id, line.id)]}
            />
          ) : (
            <li key={line.id} className="mx-2 my-3 flex items-center gap-3 text-sm font-semibold text-arsip-teks before:grow before:border-t before:border-dashed before:border-arsip-teks after:grow after:border-t after:border-dashed after:border-arsip-teks">
              <span className="text-center">{line.text}</span>
            </li>
          ),
        )}
        {isThinking && (
          <li className="flex items-center gap-3 border-l-[5px] border-agen bg-kertas px-3 py-2.5 text-sm font-semibold not-first:mt-2.5">
            <TypingDots className="bg-agen" /> {lines.length > 0 ? "Memilih langkah berikutnya" : "Menyusun rencananya"}
          </li>
        )}
      </ol>
      {summary && (
        <div className="mt-4 border-t-4 border-double border-tinta pt-2.5">
          <h4 className="font-bold">Hasil</h4>
          <Prose text={summary} className="mt-0.5 leading-snug" />
        </div>
      )}
    </>
  );
}
