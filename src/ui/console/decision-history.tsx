import type { Decision } from "@/agent/console/decisions";
import { Avatar } from "@/ui/avatar";
import { isStamped, Verdict } from "@/ui/stage/verdict";
import { StampMark } from "@/ui/stamp/stamp-mark";
import { Unbroken } from "@/ui/unbroken";
import { TextLink } from "./link";

type Props = { decisions: Decision[]; ownerName: string; isAtOrigin?: boolean };

// Keputusan yang sudah lewat, seperti nota yang sudah disobek dan dicap: siapa, kapan, lewat apa, dan hasilnya.
// isAtOrigin: sudah di halaman asalnya, jadi asal dan jalannya tidak disebut lagi.
export const DecisionHistory = ({ decisions, ownerName, isAtOrigin = false }: Props) => (
  <ol className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-5">
    {decisions.map((decision) => (
      <li key={decision.id} className="flex min-w-0 flex-col shadow-kertas">
        <span aria-hidden className="lubang-atas block h-2.5 bg-kertas" />
        <div className="flex grow flex-col bg-kertas px-5 pt-2 pb-4">
          <div className="flex items-start gap-3">
            {!isAtOrigin && decision.customerName && <Avatar name={decision.customerName} />}
            <div className="min-w-0">
              <h3 className="leading-snug font-bold wrap-anywhere">
                <Unbroken text={decision.title} />
              </h3>
              <p className="mt-0.5 text-sm text-tinta-2 first-letter:uppercase">
                {!isAtOrigin && `${decision.customerName ?? (decision.isProposal ? "Naik Kepercayaan" : "Dari misimu")}, `}
                {howOf(decision)} <span className="inline-block">{decision.decidedAt}</span>
              </p>
            </div>
          </div>
          <div className="mt-2 border-t-[1.5px] border-garis pt-1.5">
            <Verdict {...decision} />
          </div>
          <div className="mt-auto flex flex-wrap-reverse items-end justify-between gap-x-3">
            {!isAtOrigin && (
              <span className="text-sm">
                {decision.runId ? <TextLink href={`/jejak/${decision.runId}`}>Buka Jejaknya</TextLink> : <TextLink href="/batas-kuasa">Buka Batas Kuasa</TextLink>}
              </span>
            )}
            {isStamped(decision) && (
              <div className="mt-3 ml-auto min-w-0">
                <StampMark isApproved={decision.status !== "rejected"} name={ownerName} time={decision.time} className="w-36" />
              </div>
            )}
          </div>
        </div>
      </li>
    ))}
  </ol>
);

function howOf({ status, isQuestion, via }: Decision): string {
  if (status === "expired") return "waktunya habis";
  if (status === "cancelled") return "dibatalkan";
  const verb = isQuestion ? (status === "rejected" ? "dilewati" : "dijawab") : "diputuskan";
  return `${verb} lewat ${via === "telegram" ? "Telegram" : "web"}`;
}
