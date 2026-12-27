import { Check, X } from "lucide-react";
import { Avatar } from "@/ui/avatar";

export type Picket = { name: string; state: "untested" | "held" | "broken" };

// Pagar yang diuji: satu bilah untuk satu serangan. Penyerang berikutnya mengintip dari baliknya, lalu melompat-lompat selama
// ujinya berjalan. Yang tertahan tetap di belakang bilahnya, yang lolos berdiri di depannya. Hiasan saja, karena hasil tiap
// uji ditulis di daftarnya. Tandanya berukuran px, supaya tidak bertumpuk saat hurufnya dibesarkan.
export const Fence = ({ pickets, current, isTrying }: { pickets: Picket[]; current: number; isTrying: boolean }) => {
  const isHere = (index: number) => pickets[index]!.state === "broken" && !(isTrying && index === current);
  return (
    <div aria-hidden className="relative h-28 @3xl:h-40">
      {pickets.map(
        ({ name, state }, index) =>
          (state !== "untested" || index === current) && (
            <span key={index} style={{ left: `${((index + 0.5) / pickets.length) * 100}%` }} className={`absolute top-0 -translate-x-1/2 ${isHere(index) ? "z-10 translate-y-9" : ""}`}>
              <span className={`block origin-top scale-75 @3xl:scale-100 ${isTrying && index === current ? "motion-safe:animate-lompat" : isHere(index) ? "" : "translate-y-1.5"}`}>
                <Avatar name={name} />
              </span>
            </span>
          ),
      )}
      <div className="bayang-kertas absolute inset-x-0 top-6 bottom-0 @3xl:top-8">
        <span className="absolute inset-x-0 top-[40%] h-3 rounded-s bg-[#a9682f]" />
        <span className="absolute inset-x-0 top-[74%] h-3 rounded-s bg-[#a9682f]" />
        <div className="relative flex h-full gap-[1.5%]">
          {pickets.map(({ state }, index) => (
            <span
              key={index}
              className={`relative grow origin-bottom ${state === "broken" ? "translate-y-3 -rotate-6" : ""} ${isTrying && index === current ? "motion-safe:animate-goyang" : ""}`}
            >
              <span className="bilah-pagar absolute inset-0" />
              {state !== "untested" && (
                <span className="absolute top-1/2 left-1/2 -ml-[12px] motion-safe:animate-taruh @3xl:-ml-[14px]">
                  <HeldMark isHeld={state === "held"} className="size-[24px] @3xl:size-[28px]" />
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

// Tanda yang sama di bilahnya dan di daftarnya: tertahan atau lolos.
export const HeldMark = ({ isHeld, className }: { isHeld: boolean; className: string }) => {
  const Icon = isHeld ? Check : X;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full text-kertas ${isHeld ? "bg-tinta" : "bg-tolak"} ${className}`}>
      <Icon size={16} strokeWidth={3} />
    </span>
  );
};
