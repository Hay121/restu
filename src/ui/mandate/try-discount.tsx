import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { Avatar } from "@/ui/avatar";
import { CONTROL } from "@/ui/control";
import type { Zone } from "@/ui/ruler";

const ANSWER = { auto: "otomatis", ask: "minta restumu", deny: "ditolak" };

// Contoh langsung di bawah mistar diskon: Dimas berdiri di angka yang ia minta, dan bisa digeser untuk mencoba angka lain.
// Letaknya dihitung seperti penanda mistarnya (src/ui/ruler.tsx), jadi garisnya selalu jatuh tepat di angkanya.
export function TryDiscount({ zones, max, className = "" }: { zones: Zone[]; max: number; className?: string }) {
  const id = useId();
  const [percent, setPercent] = useState(20);
  const { control } = zones.find(({ upTo }) => upTo === null || percent <= upTo)!;
  const { icon: Icon, fill } = CONTROL[control];
  const part = percent / max;
  return (
    <div className={`relative pt-15 [--lebar-jari:3.25rem] ${className}`}>
      <label htmlFor={id} className="sr-only">
        Coba angka yang diminta Dimas
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={1}
        value={percent}
        aria-valuetext={`${percent} persen, ${ANSWER[control]}`}
        onChange={(event) => setPercent(Math.max(1, event.target.valueAsNumber))}
        className="geser peer absolute inset-x-0 top-0 z-10 h-13 w-full cursor-grab touch-pan-y active:cursor-grabbing"
      />
      <span aria-hidden style={{ left: `calc((100% - var(--lebar-jari)) * ${part})` }} className="pointer-events-none absolute top-0 flex h-13 w-(--lebar-jari) items-center justify-center rounded-full outline-tinta peer-focus-visible:outline-3">
        <span className="absolute bottom-full left-1/2 -z-10 -mb-2 h-20 w-0.5 -translate-x-1/2 bg-tinta" />
        {percent > 3 && <ChevronLeft size={18} strokeWidth={2.5} className="absolute right-full -mr-0.5" />}
        <span className="rounded-full border-3 border-tinta bg-kertas shadow-kertas">
          <Avatar name="Dimas Aryo" />
        </span>
        {percent < max - 3 && <ChevronRight size={18} strokeWidth={2.5} className="absolute left-full -ml-0.5" />}
      </span>
      <p
        style={{ left: `calc(var(--lebar-jari) / 2 - 18px + (100% - var(--lebar-jari) + 36px) * ${part})`, translate: `${-part * 100}% 0` }}
        className={`relative flex w-fit items-center gap-2 rounded-m px-4 py-2 text-sm font-bold @sm:text-base ${fill}`}
      >
        <span aria-hidden style={{ left: `calc(18px + (100% - 36px) * ${part})` }} className="absolute -top-2 h-2 w-4 -translate-x-1/2 bg-inherit [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
        <Icon size={19} strokeWidth={2} aria-hidden className="shrink-0" />
        Diskon {percent}% dari Dimas: {ANSWER[control]}
      </p>
    </div>
  );
}
