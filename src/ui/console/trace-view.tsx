"use client";

import { useState } from "react";
import type { OpenedTrace } from "@/agent/trace/runs";
import { formatSpan, formatWib } from "@/lib/time";
import { TraceHead } from "@/ui/trace/head";
import { Plan } from "@/ui/trace/plan";
import { RunFacts, RunSteps } from "@/ui/trace/run";

// Satu run untuk dibaca ulang. Di layar lebar rencananya di kiri dan tetap terlihat selama langkahnya digulir.
export function TraceView({ trace }: { trace: OpenedTrace }) {
  const [isTechnical, setTechnical] = useState(false);
  const { startedAt, finishedAt, plan } = trace;
  const span = finishedAt && `, selama ${formatSpan(Date.parse(finishedAt) - Date.parse(startedAt))}`;
  return (
    <section aria-label="Jejak" className="mt-3 rounded-l bg-jejak-latar px-4 pt-2 pb-6 text-jejak-teks **:focus-visible:outline-jejak-teks lg:px-6">
      <TraceHead isTechnical={isTechnical} onTechnical={setTechnical} />
      <RunFacts {...trace} time={`${formatWib(new Date(startedAt))}${span ?? ""}`} />
      <div className={`mt-6 grid grid-cols-1 gap-x-10 gap-y-6 ${plan.length > 0 ? "lg:grid-cols-[17rem_minmax(0,1fr)]" : ""}`}>
        {plan.length > 0 && (
          <div className="lg:sticky lg:top-20 lg:self-start">
            <h3 className="font-bold">Rencana</h3>
            <Plan steps={plan} className="mt-2" />
          </div>
        )}
        <div className="min-w-0 max-w-2xl">
          <h3 className="font-bold">Langkah</h3>
          <RunSteps {...trace} isTechnical={isTechnical} />
        </div>
      </div>
    </section>
  );
}
