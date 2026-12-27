import type { StageView } from "@/agent/trace/stage";
import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import type { Speech } from "./speech";

// isBrief: ada kartu di bawahnya. Di layar yang pendek nama percakapannya mengalah, karena kartunya sudah menyebutnya.
type Props = Speech & { stage: StageView; customerName: string; isLoading: boolean; isBrief: boolean };

// Restu berdiri di tepi kertas di bawahnya: siapa yang memegang percakapan yang dibuka, dan yang sedang ia ucapkan.
export const RestuSays = ({ mood, text, stage, customerName, isLoading, isBrief }: Props) => (
  <div className="flex items-end gap-4 @max-3xs:gap-3">
    <Restu mood={mood} className="h-16 @max-3xs:h-12" />
    <div className="mb-2 min-w-0">
      <p className={`mb-0.5 pl-0.5 text-sm leading-tight font-semibold ${isBrief ? "[@media(max-height:46rem)]:sr-only" : ""}`}>
        {customerName}
        {!isLoading && `: ${holderOf(stage)}`}
      </p>
      <Bubble className="px-4 py-2 @max-3xs:px-2.5">
        <p className="leading-snug font-bold wrap-anywhere">{text}</p>
      </Bubble>
    </div>
  </div>
);

function holderOf({ agent, conversation, activity }: StageView): string {
  if (!conversation) return "belum pernah menulis";
  if (activity === "stopping") return "Restu sedang berhenti";
  if (conversation.isTakenOver) return "kamu yang melayani";
  if (agent.isPaused) return "Restu dijeda";
  if (conversation.isBlocked && activity === "idle") return "kamu blokir, jadi Restu tidak membalas";
  return { working: "Restu sedang bekerja", waiting: "menunggu keputusanmu", stuck: "belum selesai", idle: "ditangani Restu" }[activity];
}
