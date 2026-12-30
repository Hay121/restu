"use client";

import { ArrowDown, ChevronDown } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { formatSpan } from "@/lib/time";
import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { FileLinks } from "@/ui/file-links";
import { Fold } from "@/ui/fold";
import { Printout } from "@/ui/paper/printout";
import { LoadingTrace } from "@/ui/trace/loading";
import { Plan, PlanBar, planSize } from "@/ui/trace/plan";
import { RunStatus, titleOf } from "@/ui/trace/run";
import { RunSteps } from "@/ui/trace/steps";
import { useFollowedPanel } from "@/ui/trace/use-followed-panel";
import { usePrinting } from "@/ui/trace/use-printing";
import { TypingDots } from "@/ui/typing-dots";
import { keepUnits, Unbroken } from "@/ui/unbroken";
import { isArriving, isCutShort, isHeld, type Speech } from "./speech";

type Run = StageView["runs"][number];
// isReplay: Mode Tur, jadi halaman Jejaknya tidak ada.
type Props = { stage: StageView; speech: Speech; isLoading: boolean; isReplay?: boolean };

// Restu sendiri: yang ia ucapkan, lalu langkah-langkahnya yang tercetak di kertas di bawah kakinya. Hanya pekerjaan terakhirnya;
// yang lama ada di halaman Jejak.
export function RestuPanel({ stage, speech, isLoading, isReplay = false }: Props) {
  const isNext = isArriving(stage) || (isHeld(stage) && !isCutShort(stage)); // Ada pesan yang belum mulai dikerjakan, jadi pekerjaan lamanya bukan jawabannya.
  const latest = isNext ? undefined : stage.runs[0];
  const { panel, newest, isBehind, goToNewest } = useFollowedPanel(latest);
  const delays = usePrinting(stage.runs, isLoading);
  return (
    <section aria-label="Restu" className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-13 shrink-0 items-center justify-between gap-2 max-lg:sr-only">
        <h2 className="text-xl font-extrabold">Restu</h2>
        <p className="text-sm">Asisten AI toko</p>
      </div>
      <div className="flex shrink-0 items-end gap-3.5 max-lg:pt-1">
        <Restu mood={speech.mood} className="h-24 lg:h-28" />
        <Bubble className="mb-4 px-4 py-2.5 lg:mb-6">
          <p aria-live="polite" className="leading-snug font-bold wrap-anywhere">
            {keepUnits(speech.text)}
          </p>
        </Bubble>
      </div>
      <div className="@container relative flex min-h-0 flex-1 flex-col">
        {/* Kertasnya setinggi isinya, lalu menggulung. Selebar panel (100cqw), jadi bilah gulungnya menumpang di tepi berlubang. */}
        <div ref={panel} className="panel-gulung min-h-0 overflow-x-hidden bg-arsip shadow-kertas" tabIndex={0} role="group" aria-label="Langkah Restu">
          <Printout className="w-[100cqw] shadow-none!">
            {latest ? (
              <div key={latest.id} ref={newest}>
                <RunHead {...latest} />
                <div data-steps className="pt-2.5">
                  <RunSteps {...latest} summary={latest.trigger === "owner_mission" ? latest.summary : null} isBrief delays={delays} />
                </div>
                {latest.finishedAt && <FileLinks files={latest.files} />}
                {latest.finishedAt && !isReplay && (
                  <a href={`/jejak/${latest.id}`} className="mt-1.5 inline-flex min-h-11 items-center text-sm font-bold underline decoration-[1.5px] underline-offset-4">
                    Lihat Jejak lengkap
                  </a>
                )}
              </div>
            ) : isLoading ? (
              <LoadingTrace />
            ) : isArriving(stage) ? (
              <p className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                <TypingDots className="bg-agen" /> Membaca pesannya
              </p>
            ) : (
              <p className="min-h-11 py-2 text-sm font-semibold">Tiap langkahku nanti tercetak di sini, lengkap dengan alasannya.</p>
            )}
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

// Sebab gagalnya ada di sisi pemilik, karena ia yang bisa menyuruh Restu mencoba lagi.
function RunHead({ goal, trigger, status, startedAt, finishedAt, plan }: Run) {
  const span = finishedAt && formatSpan(Date.parse(finishedAt) - Date.parse(startedAt));
  const isOver = finishedAt !== null;
  const steps = <Plan steps={plan} isWaiting={status === "waiting_approval"} isOver={isOver} className="pt-1 pb-1.5 text-sm text-arsip-teks" />;
  return (
    <>
      <h3 className="line-clamp-3 text-lg leading-tight font-extrabold wrap-anywhere">
        <Unbroken text={titleOf({ goal })} />
      </h3>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm">
        <RunStatus status={status} /> {span && keepUnits(status === "completed" ? `dalam ${span}` : `setelah ${span}`)}
      </p>
      {/* Rencananya yang menarik hanya bila perintahnya satu kalimat. Di percakapan, langkah yang tercetak sudah cukup bercerita. */}
      {plan.length > 0 && trigger !== "owner_mission" && (
        <Fold title={planSize(plan)} className="text-sm">
          {steps}
        </Fold>
      )}
      {plan.length > 0 && trigger === "owner_mission" && (
        <details open className="group mt-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 -outline-offset-3 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 grow pt-1.5">
              <PlanBar steps={plan} isOver={isOver} />
            </span>
            <ChevronDown size={16} strokeWidth={2.2} className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
          </summary>
          {steps}
        </details>
      )}
    </>
  );
}
