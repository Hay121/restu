import { CircleX, LoaderCircle } from "lucide-react";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import type { Mission } from "@/agent/console/missions";
import { formatMoment } from "@/lib/time";
import { FileLinks } from "@/ui/file-links";
import { Prose } from "@/ui/prose";
import { countFailed, Plan, PlanBar } from "@/ui/trace/plan";
import { tellProgress } from "@/ui/trace/run";
import { Unbroken } from "@/ui/unbroken";
import { DecisionStack } from "./decision-stack";
import { TextLink } from "./link";
import { Note } from "./note";
import { endingOf } from "./run-list";

type Props = { mission: Mission; cards: ConsoleCard[]; decisions: Decision[]; now: Date; ownerName: string; customerId: string };

// Satu misi lengkap: surat perintahnya, keputusan yang dimintanya, lalu laporannya. Di layar sempit kartunya tampil sebelum
// rencananya, karena itu yang ditunggu. Begitu tempatnya cukup, rencananya menyambung di bawah perintahnya.
export function MissionSheet({ mission, cards, decisions, now, ownerName, customerId }: Props) {
  const { id, goal, plan, status, createdAt, finishedAt } = mission;
  const hasPlan = plan.length > 0;
  const failed = countFailed(plan);
  return (
    <section aria-label="Misi terakhir" className={`grid grid-cols-1 gap-x-9 gap-y-5 ${hasPlan ? "@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] @3xl:grid-rows-[auto_1fr] @3xl:gap-y-0" : ""}`}>
      <div className="min-w-0 bg-kertas px-5 pt-4 pb-5 shadow-kertas @max-3xs:px-3">
        <h2 tabIndex={-1} className="text-xl font-extrabold wrap-anywhere">
          {goal}
        </h2>
        <p className="mt-1.5 text-sm text-tinta-2">
          Perintahmu, {formatMoment(createdAt, now)}. {endingOf(mission)}
          {failed > 0 && ` ${failed} langkah gagal.`}
        </p>
      </div>
      <div className={`min-w-0 ${hasPlan ? "@3xl:col-start-2 @3xl:row-span-2" : ""}`}>
        {/* Tepi atas kartunya sejajar dengan surat perintahnya. */}
        <div className={cards.some((card) => card.status === "pending") ? "-mt-3" : ""}>
          <DecisionStack cards={cards} history={decisions} ownerName={ownerName} customerId={customerId} isAtOrigin>
            {null}
          </DecisionStack>
        </div>
        <Progress {...mission} />
        <FileLinks files={mission.files} />
        <TextLink href={`/jejak/${id}`}>Lihat langkahnya di Jejak</TextLink>
      </div>
      {hasPlan && (
        <div className="self-start bg-kertas px-5 pt-4 pb-6 shadow-kertas @3xl:col-start-1 @3xl:border-t-2 @3xl:border-dashed @3xl:border-meja @max-3xs:px-3">
          <h3 className="text-lg font-extrabold">Rencana</h3>
          <div role="status" className="mt-2.5">
            <PlanBar steps={plan} isOver={finishedAt !== null} />
          </div>
          <Plan steps={plan} isWaiting={status === "waiting_approval"} isOver={finishedAt !== null} className="mt-4 gap-2.5" />
        </div>
      )}
    </section>
  );
}

// Yang sedang dikerjakan, atau akhirnya. Selama menunggu restu, kartunya sudah menjelaskan semuanya.
function Progress({ status, report, lastStep }: Mission) {
  if (status === "waiting_approval") return null;
  if (status === "queued" || status === "running") {
    const [title, text] =
      status === "queued"
        ? ["Segera dikerjakan", "Restu akan membaca perintahmu, lalu menyusun rencananya."]
        : ["Sedang dikerjakan", lastStep ? tellProgress(lastStep) : "Restu sedang membaca perintahmu dan menyusun rencananya."];
    return (
      <div className="bg-arsip px-5 py-4 shadow-kertas @max-3xs:px-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-agen">
          <LoaderCircle size={18} strokeWidth={2.1} className="shrink-0 motion-safe:animate-spin" aria-hidden /> {title}
        </h3>
        <p className="mt-1 text-lg font-semibold">
          <Unbroken text={text} />
        </p>
      </div>
    );
  }
  if (status === "completed") {
    return (
      report && (
        <Note>
          <h3 className="text-lg font-extrabold">Laporan</h3>
          <Prose text={report} className="mt-1.5 text-lg" />
        </Note>
      )
    );
  }
  return (
    <div className="bg-kertas px-5 py-4 shadow-kertas @max-3xs:px-3">
      <h3 className="flex items-center gap-2 font-extrabold">
        <CircleX size={20} strokeWidth={2} className="shrink-0" aria-hidden /> Berhenti sebelum selesai
      </h3>
      <p className="mt-1">Yang sudah dikerjakan tetap berlaku dan tercatat di Jejak. Kirim lagi perintahnya kalau masih perlu.</p>
    </div>
  );
}
