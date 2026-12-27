import type { Decision } from "@/agent/console/decisions";
import { isStamped, Verdict } from "@/ui/stage/verdict";
import { StampMark } from "@/ui/stamp/stamp-mark";
import { TextLink } from "./link";

// Keputusan yang sudah lewat, seperti tumpukan nota yang sudah dicap: siapa, kapan, lewat apa, dan hasilnya.
// isAtOrigin: sudah di halaman asalnya, jadi asal dan jalannya tidak disebut lagi.
export const DecisionHistory = ({ decisions, ownerName, isAtOrigin = false }: { decisions: Decision[]; ownerName: string; isAtOrigin?: boolean }) => (
  <ol className="mt-4 grid grid-cols-1 gap-3">
    {decisions.map((decision) => (
      <li key={decision.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-m border border-garis bg-kertas px-4 pt-3 pb-1">
        <div className={`min-w-0 flex-1 basis-72 ${isAtOrigin ? "pb-2" : ""}`}>
          <h2 className="font-bold">{decision.title}</h2>
          <p className="text-sm text-tinta-2 first-letter:uppercase">
            {!isAtOrigin && `${decision.customerName ?? (decision.isProposal ? "Naik Kepercayaan" : "Dari misimu")}, `}
            {howOf(decision)} {decision.decidedAt}
          </p>
          <Verdict {...decision} />
          {!isAtOrigin && (decision.runId ? <TextLink href={`/jejak/${decision.runId}`}>Lihat langkahnya di Jejak</TextLink> : <TextLink href="/batas-kuasa">Buka Batas Kuasa</TextLink>)}
        </div>
        {isStamped(decision) && (
          <div className="ml-auto pb-3">
            <StampMark isApproved={decision.status !== "rejected"} name={ownerName} time={decision.time} className="w-44" />
          </div>
        )}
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
