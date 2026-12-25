"use client";

import { useEffect, useRef, useState } from "react";
import type { Trace } from "@/agent/trace/read";
import { formatClock } from "@/lib/time";
import { TraceHead } from "@/ui/trace/head";
import { Plan } from "@/ui/trace/plan";
import { RUN_STATUS, RunFacts, RunSteps } from "@/ui/trace/run";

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
      <div className="px-4 pt-2 @max-3xs:px-2">
        <TraceHead isTechnical={isTechnical} onTechnical={setTechnical} />
      </div>

      <div ref={panel} className="panel-gulung relative min-h-0 flex-1 px-4 pb-4 @max-3xs:px-2" tabIndex={0} role="group" aria-label="Langkah agen">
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
              Pukul {formatClock(new Date(run.startedAt))}: {run.goal.replace(/\.$/, "")}, {RUN_STATUS[run.status].toLowerCase()}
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

const Run = ({ isTechnical, ...run }: Trace & { isTechnical: boolean }) => (
  <div className="mt-1">
    <h3 className="font-semibold">{run.goal}</h3>
    <RunFacts {...run} />
    {run.plan.length > 0 && <Plan steps={run.plan} className="mt-3 rounded-m border border-jejak-redup/40 p-3 text-sm" />}
    <RunSteps {...run} isTechnical={isTechnical} />
  </div>
);
