import type { StageView } from "@/agent/trace/stage";
import { StepArt, type StepKind } from "@/ui/art/step-art";
import { orderStatusLabel } from "@/ui/order-status";

type Status = StageView["orders"][number]["status"];

const PATH: StepKind[] = ["draft", "paid", "packing", "courier", "home"];
const REACHED: Partial<Record<Status, number>> = { draft: 0, awaiting_payment: 1, paid: 1, processing: 2, shipped: 3, delivered: 4 };

const CHANGING = "motion-safe:transition motion-safe:duration-500";

// Jalan pesanannya dari draf sampai rumah pelanggan. Yang sekarang dilingkari dan bernama, yang belum masih bayangan.
// isArriving: sampainya selagi dilihat, jadi skuternya diantar dulu ke rumah, dan rumahnya baru menyala saat ia tiba.
// Hiasan saja: tahapnya sudah ditulis di kepala notanya.
export function OrderPath({ status, isArriving }: { status: Status; isArriving: boolean }) {
  const now = REACHED[status];
  if (now === undefined) return null;
  const isWaiting = status === "awaiting_payment"; // Uangnya belum datang.
  return (
    <div aria-hidden className="isolate -mx-1 mt-4 flex pb-6">
      {PATH.map((kind, index) => {
        const isNow = index === now, isComing = index > now || (isWaiting && isNow);
        return (
          <span key={kind} className={`relative flex flex-1 justify-center ${isArriving && isNow ? "[&_*]:motion-safe:delay-500" : ""}`}>
            {index > 0 && <span className={`absolute top-1/2 right-1/2 -z-10 w-full border-t-[2.5px] ${CHANGING} ${index > now ? "border-garis" : "border-tinta"}`} />}
            <span className={`grid aspect-square w-full max-w-13 place-items-center rounded-full outline-2 -outline-offset-1 ${CHANGING} ${isNow ? "bg-air outline-tinta" : "bg-kertas outline-transparent"}`}>
              <StepArt kind={kind} className={`aspect-square w-[70%] ${CHANGING} ${isComing ? "opacity-45 grayscale" : ""} ${isArriving && kind === "courier" ? "motion-safe:animate-pulang" : ""}`} />
            </span>
            {isNow && <span className="absolute top-full mt-1 text-sm leading-tight font-bold whitespace-nowrap">{orderStatusLabel(status)}</span>}
            {isNow && isArriving && (
              <span className="invisible absolute inset-0 grid place-items-center motion-safe:animate-tiba">
                <StepArt kind="courier" className="aspect-square w-[70%] max-w-9" />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
