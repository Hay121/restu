import { formatClock, formatMoment } from "@/lib/time";
import type { Step } from "./order-steps";
import { StepArt } from "@/ui/art/step-art";

// Jalan pesanan dari draf sampai rumah pelanggan. Yang sudah dilewati berwarna dengan jalan penuh, yang sekarang berdiri di
// atas kertas, dan yang belum masih bayangan. Kalau sempit, misalnya karena hurufnya dibesarkan, langkahnya bersusun ke bawah.
export const OrderJourney = ({ steps, now }: { steps: Step[]; now: Date }) => (
  <ol aria-label="Tahap pesanan" className="isolate -mx-2 mt-5 flex @max-[19rem]:flex-col">
    {steps.map(({ kind, label, at, state }, index) => (
      <li key={kind} aria-current={state === "now" ? "step" : undefined} className="relative flex min-w-0 flex-1 flex-col items-center px-0.5 text-center @max-[19rem]:flex-row @max-[19rem]:gap-3">
        {index > 0 && (
          <span
            aria-hidden
            className={`absolute top-[1.65rem] right-1/2 -z-10 w-full border-t-[3px] @max-[19rem]:hidden @xl:top-10 ${state === "next" ? "border-dashed border-tinta/30" : "border-tinta"}`}
          />
        )}
        <span className={`relative grid place-items-center rounded-full p-2 @xl:p-2.5 ${state === "now" ? "bg-kertas shadow-kertas" : "bg-meja"}`}>
          <StepArt kind={kind} className={`size-10 @max-[19rem]:size-8 @xl:size-15 ${state === "next" ? "opacity-40 grayscale" : ""}`} />
        </span>
        <span className={`mt-1.5 text-sm leading-tight @max-[19rem]:mt-0 @max-[19rem]:text-lg @xl:text-base ${state === "now" ? "font-extrabold" : "font-semibold"}`}>
          {label}
          {state === "next" && <span className="sr-only">, belum</span>}
        </span>
        {at && state !== "next" && (
          <span className="text-sm max-sm:hidden">
            {formatMoment(at, now)}
            {formatMoment(at, now) !== formatClock(at) && `, ${formatClock(at)}`}
          </span>
        )}
      </li>
    ))}
  </ol>
);
