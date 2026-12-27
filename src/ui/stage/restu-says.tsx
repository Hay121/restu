import type { StageView } from "@/agent/trace/stage";
import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import type { Speech } from "./speech";

type Run = StageView["runs"][number];

// isBrief: ada kartu di bawahnya. Di layar yang pendek nama percakapannya mengalah, karena kartunya sudah menyebutnya.
type Props = Speech & { stage: StageView; run: Run | undefined; customerName: string; isLoading: boolean; isBrief: boolean };

// Restu berdiri di tepi kertas di bawahnya: siapa yang memegang percakapan yang dibuka atau misinya, dan yang sedang ia ucapkan.
export const RestuSays = ({ mood, text, stage, run, customerName, isLoading, isBrief }: Props) => (
  <div className="flex items-end gap-4 @max-3xs:gap-3">
    <Restu mood={mood} className="h-16 @max-3xs:h-12" />
    <div className="mb-2 min-w-0">
      <p className={`mb-0.5 pl-0.5 text-sm leading-tight font-semibold ${isBrief ? "[@media(max-height:46rem)]:sr-only" : ""}`}>
        {isLoading ? customerName : holderOf(stage, run, customerName)}
      </p>
      <Bubble className="px-4 py-2 @max-3xs:px-2.5">
        <p className="leading-snug font-bold wrap-anywhere">{text}</p>
      </Bubble>
    </div>
  </div>
);

const MISSION: Record<Run["status"], string> = {
  queued: "segera dikerjakan",
  running: "sedang dikerjakan",
  waiting_approval: "menunggu restumu",
  completed: "selesai",
  failed: "belum berhasil",
  cancelled: "dihentikan",
};

// Yang disebut sama dengan yang diucapkan: kartu paling atas, selain itu run yang dikabarkan.
export function holderOf(stage: StageView, run: Run | undefined, customerName: string): string {
  const { agent, conversation, approvals } = stage;
  const asked = approvals.find(({ status }) => status === "pending");
  const isMission = asked ? asked.customerId === null && !asked.isProposal : run?.trigger === "owner_mission";
  if (isMission && !agent.isPaused && !conversation?.isTakenOver) {
    if (asked) return `Misimu: ${waitingFor(asked)}`;
    if (run) return `Misimu: ${MISSION[run.status]}`;
  }
  return `${customerName}: ${chatState(stage)}`;
}

const waitingFor = (card: { isQuestion: boolean } | undefined) => (card?.isQuestion ? "menunggu jawabanmu" : "menunggu restumu");

function chatState({ agent, conversation, activity, approvals, customerId }: StageView): string {
  if (!conversation) return "belum pernah menulis";
  if (activity === "stopping") return "Restu sedang berhenti";
  if (conversation.isTakenOver) return "kamu yang melayani";
  if (agent.isPaused) return "Restu dijeda";
  if (conversation.isBlocked && activity === "idle") return "kamu blokir, jadi Restu tidak membalas";
  const waiting = waitingFor(approvals.find((card) => card.status === "pending" && card.customerId === customerId));
  return { working: "Restu sedang bekerja", waiting, stuck: "belum selesai", idle: "ditangani Restu" }[activity];
}
