import { ChevronDown } from "lucide-react";
import type { Mission } from "@/agent/console/missions";
import { formatMoment } from "@/lib/time";
import { FileLinks } from "@/ui/file-links";
import { Plan, PlanBar } from "@/ui/trace/plan";
import { TextLink } from "./link";
import { endingOf } from "./run-list";

// Misi yang sudah lewat. Rencana dan laporannya dibuka di tempat.
export const PastMissions = ({ missions, now }: { missions: Mission[]; now: Date }) => (
  <section className="mt-10">
    <h2 className="text-lg font-bold">Misi sebelumnya</h2>
    <ul className="mt-3 divide-y divide-garis rounded-m border border-garis bg-permukaan">
      {missions.map((mission) => (
        <li key={mission.id}>
          <PastMission mission={mission} now={now} />
        </li>
      ))}
    </ul>
  </section>
);

function PastMission({ mission, now }: { mission: Mission; now: Date }) {
  const { id, goal, plan, report, files, createdAt } = mission;
  const hasPlan = plan.length > 0; // Kosong bila misinya berhenti sebelum rencananya jadi.
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 basis-64">
          <span className="block font-semibold wrap-anywhere">{goal}</span>
          <span className="text-sm text-tinta-2">
            {formatMoment(createdAt, now)}. {endingOf(mission)}
          </span>
        </span>
        {hasPlan && (
          <span className="flex-1 basis-44 @2xl:max-w-56">
            <PlanBar steps={plan} />
          </span>
        )}
        <ChevronDown size={20} strokeWidth={1.75} className="shrink-0 group-open:rotate-180" aria-hidden />
      </summary>
      <div className={`grid grid-cols-1 gap-x-10 gap-y-3 border-t border-garis px-4 py-3 ${hasPlan ? "@2xl:grid-cols-[17rem_minmax(0,1fr)]" : ""}`}>
        {hasPlan && <Plan steps={plan} className="content-start text-sm" />}
        <div className="min-w-0">
          {report && <p className="max-w-xl whitespace-pre-line wrap-anywhere">{report}</p>}
          <FileLinks files={files} />
          <TextLink href={`/jejak/${id}`}>Lihat langkahnya di Jejak</TextLink>
        </div>
      </div>
    </details>
  );
}
