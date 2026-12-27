import type { StageView } from "@/agent/trace/stage";
import { StepArt, type StepKind } from "@/ui/art/step-art";

type Status = StageView["orders"][number]["status"];

const PATH: StepKind[] = ["draft", "paid", "packing", "courier", "home"];
const REACHED: Partial<Record<Status, number>> = { draft: 0, awaiting_payment: 1, paid: 1, processing: 2, shipped: 3, delivered: 4 };

// Jalan pesanannya dari draf sampai rumah pelanggan. Yang sekarang berdiri di atas lingkaran, yang belum masih bayangan.
// Hiasan saja: tahapnya sudah ditulis di kepala notanya.
export function OrderPath({ status }: { status: Status }) {
  const now = REACHED[status];
  if (now === undefined) return null;
  const isWaiting = status === "awaiting_payment"; // Uangnya belum datang.
  return (
    <div aria-hidden className="isolate mt-3 flex">
      {PATH.map((kind, index) => (
        <span key={kind} className="relative flex flex-1 justify-center">
          {index > 0 && (
            <span className={`absolute top-1/2 right-1/2 -z-10 w-full border-t-[2.5px] motion-safe:transition-colors motion-safe:duration-500 ${index > now ? "border-garis" : "border-tinta"}`} />
          )}
          <span className={`grid aspect-square w-full max-w-13 place-items-center rounded-full motion-safe:transition-colors motion-safe:duration-500 ${index === now ? "bg-meja" : "bg-kertas"}`}>
            <StepArt kind={kind} className={`aspect-square w-[70%] motion-safe:transition-[opacity,filter] motion-safe:duration-500 ${index > now || (isWaiting && index === now) ? "opacity-45 grayscale" : ""}`} />
          </span>
        </span>
      ))}
    </div>
  );
}
