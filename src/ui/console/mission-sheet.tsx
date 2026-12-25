import { CircleX, LoaderCircle } from "lucide-react";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import type { Mission } from "@/agent/console/missions";
import { formatMoment } from "@/lib/time";
import { FileLinks } from "@/ui/file-links";
import { Plan, PlanBar } from "@/ui/trace/plan";
import { DecisionStack } from "./decision-stack";
import { TextLink } from "./link";
import { Note } from "./note";
import { endingOf } from "./run-list";

type Props = { mission: Mission; cards: ConsoleCard[]; decisions: Decision[]; now: Date; ownerName: string; customerId: string };

// Satu misi lengkap: rencananya, keputusan yang dimintanya, lalu laporannya. Di layar sempit kartunya tampil sebelum
// rencananya, karena itu yang ditunggu. Begitu tempatnya cukup, rencananya di samping.
export function MissionSheet({ mission, cards, decisions, now, ownerName, customerId }: Props) {
  const { id, goal, plan, createdAt } = mission;
  const hasPlan = plan.length > 0;
  return (
    <section aria-label="Misi terakhir">
      <h2 tabIndex={-1} className="text-xl leading-snug font-bold text-pretty wrap-anywhere">
        {goal}
      </h2>
      <p className="mt-1 text-sm text-tinta-2">
        Dikirim {formatMoment(createdAt, now)}. {endingOf(mission)}
      </p>
      <div className={`mt-3 grid grid-cols-1 gap-x-10 gap-y-6 ${hasPlan ? "@2xl:grid-cols-[17rem_minmax(0,1fr)]" : ""}`}>
        <div className={`min-w-0 ${hasPlan ? "@2xl:col-start-2" : ""}`}>
          <DecisionStack cards={cards} history={decisions} ownerName={ownerName} customerId={customerId} isAtOrigin>
            {null}
          </DecisionStack>
          <Progress {...mission} />
          <FileLinks files={mission.files} />
          <TextLink href={`/jejak/${id}`}>Lihat langkahnya di Jejak</TextLink>
        </div>
        {hasPlan && (
          <div className="@2xl:col-start-1 @2xl:row-start-1 @2xl:mt-3">
            <h3 className="font-bold">Rencana</h3>
            <div role="status" className="mt-2">
              <PlanBar steps={plan} />
            </div>
            <Plan steps={plan} className="mt-3 gap-2" />
          </div>
        )}
      </div>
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
        : ["Sedang dikerjakan", lastStep ?? "Restu sedang membaca perintahmu dan menyusun rencananya."];
    return (
      <div className="mt-3 rounded-m border border-garis bg-permukaan p-4 shadow-kartu">
        <h3 className="flex items-center gap-2 font-semibold text-agen">
          <LoaderCircle size={20} strokeWidth={1.75} className="shrink-0 motion-safe:animate-spin" aria-hidden /> {title}
        </h3>
        <p className="mt-1">{text}</p>
      </div>
    );
  }
  if (status === "completed") {
    return (
      report && (
        <div className="mt-3">
          <Note>
            <h3 className="font-bold">Laporan</h3>
            <p className="mt-1 whitespace-pre-line wrap-anywhere">{report}</p>
          </Note>
        </div>
      )
    );
  }
  return (
    <div className="mt-3 rounded-m border border-garis bg-permukaan p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <CircleX size={20} strokeWidth={1.75} className="shrink-0" aria-hidden /> Berhenti sebelum selesai
      </h3>
      <p className="mt-1">Yang sudah dikerjakan tetap berlaku dan tercatat di Jejak. Kirim lagi perintahnya kalau masih perlu.</p>
    </div>
  );
}
