"use client";

import { useState } from "react";
import type { OpenedTrace } from "@/agent/trace/runs";
import { Printout } from "@/ui/paper/printout";
import { TraceHead } from "@/ui/trace/head";
import { Plan } from "@/ui/trace/plan";
import { RunFacts } from "@/ui/trace/run";
import { RunSteps } from "@/ui/trace/steps";
import { usePrinting } from "@/ui/trace/use-printing";
import { TextLink } from "./link";

// Satu run untuk dibaca ulang, di selembar kertas yang sama. Bila muat, keadaan dan rencananya di kiri dan tetap terlihat
// selama langkahnya digulir.
export function TraceView({ trace }: { trace: OpenedTrace }) {
  const [isTechnical, setTechnical] = useState(false);
  const delays = usePrinting([trace]);
  const { plan, status, conversationId, customerName } = trace;
  return (
    <section aria-label="Jejak" className="mt-2">
      <TraceHead title="Langkah Restu" isTechnical={isTechnical} onTechnical={setTechnical} />
      <Printout>
        <div className="grid grid-cols-1 gap-x-8 gap-y-4 @4xl:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="@4xl:sticky @4xl:top-20 @4xl:self-start">
            <RunFacts {...trace} isTechnical={isTechnical} />
            {plan.length > 0 && (
              <>
                <h3 className="mt-4 text-sm text-arsip-teks">Rencana</h3>
                <Plan steps={plan} isWaiting={status === "waiting_approval"} isOver={trace.finishedAt !== null} className="mt-1 gap-1.5 text-sm" />
              </>
            )}
            <div className="mt-2 text-sm">
              {conversationId ? <TextLink href={`/percakapan/${conversationId}`}>{`Buka percakapan ${customerName}`}</TextLink> : <TextLink href="/misi">Buka Misi</TextLink>}
            </div>
          </div>
          <div className="min-w-0">
            <h3 className="sr-only">Yang dikerjakan</h3>
            <RunSteps {...trace} isTechnical={isTechnical} delays={delays} />
          </div>
        </div>
      </Printout>
    </section>
  );
}
