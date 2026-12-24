import { LOOK } from "./look";
import type { Zone } from "./zones";

const CONTROLS = ["auto", "ask", "deny"] as const;

// Penggaris wewenang: seberapa jauh nilai boleh naik sebelum kendalinya pindah tangan. Ketiga warnanya selalu dirender,
// supaya batasnya bergeser halus. Pembaca layar mendapat kalimat di bawahnya.
export function Ruler({ zones, max }: { zones: Zone[]; max: number }) {
  return (
    <div aria-hidden className="flex h-11 overflow-hidden rounded-s">
      {CONTROLS.map((control) => {
        const zone = zones.find((other) => other.control === control);
        const width = zone ? Math.min(zone.upTo ?? max, max) - Math.min(zone.from, max) : 0;
        const { icon: Icon, label, fill } = LOOK[control];
        return (
          <div key={control} style={{ flexBasis: `${(width / max) * 100}%` }} className={`@container shrink-0 grow-0 motion-safe:transition-[flex-basis] motion-safe:duration-200 motion-safe:ease-out ${fill}`}>
            {/* Labelnya hanya tampil bila muat utuh. */}
            <p className="hidden h-full items-center justify-center gap-1.5 text-sm font-semibold whitespace-nowrap @min-[2rem]:flex">
              <Icon size={16} strokeWidth={1.75} /> <span className="hidden @min-[7rem]:inline">{label}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}
