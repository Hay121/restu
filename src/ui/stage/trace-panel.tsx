"use client";

import { ArrowDown, ChevronRight, Hourglass } from "lucide-react";
import { useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import { formatClock } from "@/lib/time";
import { Printout } from "@/ui/paper/printout";
import { ArrivingNote, BlankTrace, LoadingTrace } from "@/ui/trace/blank";
import { TraceHead } from "@/ui/trace/head";
import { RUN_STATUS, titleOf } from "@/ui/trace/run";
import { RunSheet } from "@/ui/trace/run-sheet";
import { useFollowedPanel } from "@/ui/trace/use-followed-panel";
import { usePrinting } from "@/ui/trace/use-printing";

type Props = Pick<StageView, "runs" | "activity"> & { chat: Pick<StageView["chat"][number], "sender">[]; isLoading: boolean };

// Pesan pelanggan yang sudah masuk, tetapi run-nya belum mulai.
const isArriving = ({ runs, activity, chat }: Omit<Props, "isLoading">) =>
  activity === "working" && chat.at(-1)?.sender === "customer" && !runs.some(({ status }) => status === "running");

// Jejak: apa yang dilakukan agen, alasannya, dan keputusan mesin kebijakan untuk tiap langkah. Wujudnya satu kertas sambung,
// dengan pekerjaan terbaru di atas dan yang lama terlipat di bawah garis sobeknya.
export function TracePanel({ runs, activity, chat, isLoading }: Props) {
  const [isTechnical, setTechnical] = useState(false);
  const [latest, ...earlier] = runs;
  const hasNewMessage = isArriving({ runs, activity, chat });
  const { panel, newest, head, isBehind, isHeadTall, goToNewest } = useFollowedPanel(latest);
  const delays = usePrinting(runs.flatMap((run) => run.events.map((event) => event.id)), isLoading);
  return (
    <section aria-label="Jejak" className="flex h-full min-h-0 flex-col">
      <TraceHead isTechnical={isTechnical} onTechnical={setTechnical} />
      <div className="@container relative min-h-0 flex-1">
        {/* Kertasnya selebar panel (100cqw), jadi bilah gulungnya menumpang di tepi berlubang dan tidak menyempitkan isinya. */}
        <div ref={panel} className="panel-gulung h-full overflow-x-hidden bg-arsip shadow-kertas" tabIndex={0} role="group" aria-label="Langkah agen">
          <Printout className="min-h-full w-[100cqw] shadow-none!">
            {hasNewMessage && <ArrivingNote />}
            {latest && <RunSheet key={latest.id} run={latest} isTechnical={isTechnical} delays={delays} pinned={isHeadTall ? "progress" : "head"} sheetRef={newest} headRef={head} />}
            {!latest && (isLoading ? <LoadingTrace /> : <BlankTrace isArriving={hasNewMessage} />)}
            {earlier.map((run) => (
              <details key={run.id} className="group -mx-9 border-t-2 border-dashed border-arsip-garis px-9 py-1">
                <summary className="-mx-2 flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2 text-sm font-semibold hover:bg-arsip-tua [&::-webkit-details-marker]:hidden">
                  <ChevronRight size={18} strokeWidth={2} className="shrink-0 group-open:rotate-90 motion-safe:transition-transform" aria-hidden />
                  <span className="line-clamp-3 min-w-0 grow wrap-anywhere">
                    Pukul {formatClock(new Date(run.startedAt))}: {titleOf(run)}, {RUN_STATUS[run.status].toLowerCase()}
                  </span>
                  {run.status === "waiting_approval" && <Hourglass size={24} strokeWidth={2} className="shrink-0 rounded-s bg-tunggu-isi p-1" aria-hidden />}
                </summary>
                <RunSheet run={run} isTechnical={isTechnical} delays={delays} />
              </details>
            ))}
          </Printout>
        </div>
        {isBehind && latest?.finishedAt === null && (
          <button type="button" onClick={goToNewest} aria-label="Ke langkah terbaru" title="Ke langkah terbaru" className="tombol tombol-polos tombol-kecil absolute -right-1.5 bottom-3 z-20 w-11 rounded-full p-0!">
            <ArrowDown size={20} strokeWidth={2.2} aria-hidden />
          </button>
        )}
      </div>
    </section>
  );
}
