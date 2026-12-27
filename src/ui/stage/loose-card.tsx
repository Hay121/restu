import { ChevronDown, TriangleAlert } from "lucide-react";
import { Avatar } from "@/ui/avatar";
import { CarbonCopies } from "@/ui/paper/slip";
import { keepUnits, Unbroken } from "@/ui/unbroken";
import type { FrameProps } from "./card-frame";
import { BeforeDeciding, CardStrip, Quote, Reason } from "./card-parts";

// Kartu Restu yang berjajar dengan yang lain. Tombolnya langsung di bawah yang menentukan keputusannya, dan pertimbangan
// lengkapnya dilipat di bawahnya. Di ponsel rincian notanya juga di bawah tombol (order-*), supaya tombolnya terjangkau tanpa
// menggulung. Izin berupa nota rangkap tiga; pertanyaan cukup secarik memo yang pojoknya terlipat, karena tidak ada yang dicap.
export function LooseCard({ approval, source, badge, problem, actions, children }: Omit<FrameProps, "isLoose" | "isFirst" | "amount">) {
  const { card, customerName, policyReason, reason, ruleId } = approval;
  const isMemo = badge === "Perlu jawaban";
  // Kartu dari percakapan selalu diawali riwayat pelanggannya (src/agent/approvals/request.ts).
  const about = `${customerName}: `;
  const history = card.evidence.find((line) => line.startsWith(about));
  const isFinal = card.risk === "tinggi"; // Tidak bisa ditarik lagi, jadi disebut sebelum tombolnya.
  return (
    <article className="relative isolate mr-2.5 mb-3 w-full min-w-0">
      {!isMemo && <CarbonCopies />}
      <div className={isMemo ? "bayang-kertas" : "shadow-kertas"}>
        <CardStrip {...approval} badge={badge} isShort />
        <div className={`@container relative flex flex-col bg-kertas px-5 pt-1 @max-3xs:px-3 ${isMemo ? "pojok-terlipat pb-6" : "pb-3"}`}>
          <h3 className="text-xl leading-snug font-bold">
            <Unbroken text={card.title} />
          </h3>
          {customerName ? <Asker name={customerName} history={history?.slice(about.length)} quote={card.quote} /> : <Quote {...approval} />}
          {children}
          {isFinal && (
            <p className="mt-3 flex items-start gap-2 text-sm font-bold">
              <TriangleAlert size={18} strokeWidth={2.2} aria-hidden className="mt-px shrink-0" /> {card.undo}
            </p>
          )}
          <div className="mt-3 sm:mt-4">
            <BeforeDeciding {...approval} problem={problem} />
            {actions}
          </div>
          <p className="mt-2.5 text-sm text-tinta-2 empty:hidden max-sm:order-1">{[!isMemo && policyReason, !isFinal && card.undo].filter(Boolean).join(" ")}</p>
          <details className="group mt-1 text-sm max-sm:order-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden">
              Pertimbangan Restu
              <ChevronDown size={18} strokeWidth={2.2} aria-hidden className="group-open:rotate-180 motion-safe:transition-transform" />
            </summary>
            <div className="border-t-[1.5px] border-garis pb-2">
              {!isMemo && <Reason title="Alasan Restu" text={reason} />}
              <ul className="mt-2 grid gap-1 text-tinta-2">
                {card.evidence
                  .filter((line) => line !== history)
                  .map((line, index) => (
                    <li key={index}>
                      <Unbroken text={line} />
                    </li>
                  ))}
                <li>Risiko {card.risk}</li>
                <li>Aturan {ruleId}</li>
              </ul>
              {source}
            </div>
          </details>
        </div>
      </div>
    </article>
  );
}

// Siapa yang meminta: wajahnya, riwayat belanjanya, lalu kalimatnya sendiri.
const Asker = ({ name, history, quote }: { name: string; history?: string; quote: string | null }) => (
  <>
    <div className="mt-2.5 flex items-center gap-3">
      <Avatar name={name} />
      <p className="min-w-0 leading-snug font-bold">
        {name}
        {history && <History text={history} />}
      </p>
    </div>
    {quote && (
      <p className="mt-2 rounded-m rounded-tl-none bg-air px-3 py-2 text-sm">
        <span className="line-clamp-3 wrap-anywhere">“{keepUnits(quote)}”</span>
      </p>
    )}
  </>
);

// Di ponsel yang sempit "total belanja" tidak disebut, supaya tetap sebaris.
const History = ({ text }: { text: string }) => {
  const [orders, spent] = text.split("total belanja ");
  return (
    <span className="block text-sm font-medium text-tinta-2 first-letter:uppercase">
      {orders}
      {spent && <span className="@max-[18rem]:sr-only">total belanja </span>}
      {spent}
    </span>
  );
};
