import type { Ref } from "react";
import type { Trace } from "@/agent/trace/read";
import { Unbroken } from "@/ui/unbroken";
import { Pinned } from "./pinned";
import { Plan, PlanBar } from "./plan";
import { RunFacts, titleOf } from "./run";
import { RunSteps } from "./steps";

type Props = {
  run: Trace;
  isTechnical: boolean;
  delays?: Record<string, number>; // Hanya untuk run terbaru. Baris run lama tidak tercetak lagi saat lipatannya dibuka.
  // Yang diam selama langkahnya bergulung: seluruh kepalanya, atau hanya kemajuan rencananya. Kosong untuk run lama yang
  // dibuka dari lipatannya. Judulnya sudah tertulis di lipatan itu, jadi di sini tinggal untuk pembaca layar.
  pinned?: "head" | "progress";
  sheetRef?: Ref<HTMLDivElement>;
  headRef?: Ref<HTMLDivElement>; // Tingginya harus sama saat diam maupun tidak, karena `pinned` dipilih dari tingginya.
};

// Satu run di panel Jejak: keadaan dan rencananya di kepala, lalu langkahnya. Kepalanya diam, jadi centang rencananya
// terlihat selama barisnya tercetak.
export function RunSheet({ run, isTechnical, delays, pinned, sheetRef, headRef }: Props) {
  const head = (
    <div ref={headRef}>
      <h3 className={pinned ? "line-clamp-3 text-lg leading-tight font-extrabold wrap-anywhere" : "sr-only"}>
        <Unbroken text={titleOf(run)} />
      </h3>
      <RunFacts {...run} isTechnical={isTechnical} />
      {run.plan.length > 0 && <Plan steps={run.plan} isWaiting={run.status === "waiting_approval"} className="mt-2.5 text-sm text-arsip-teks" />}
    </div>
  );
  return (
    <div ref={sheetRef} className="pb-6">
      {pinned === "head" ? <Pinned>{head}</Pinned> : <div className={pinned ? "pb-3" : "pt-1.5 pb-3"}>{head}</div>}
      {pinned === "progress" && run.plan.length > 0 && (
        <Pinned>
          <PlanBar steps={run.plan} />
        </Pinned>
      )}
      <div data-steps className={pinned ? "pt-3" : ""}>
        <RunSteps {...run} isTechnical={isTechnical} delays={delays} />
      </div>
    </div>
  );
}
