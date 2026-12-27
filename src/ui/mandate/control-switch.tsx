import { Lock } from "lucide-react";
import type { CSSProperties } from "react";
import type { Action } from "@/agent/mandate/view";
import { CONTROL } from "@/ui/control";
import type { Control } from "./zones";

const PLACES: Control[] = ["auto", "ask", "deny"];
const KEY: Record<Control, { edge: string; ink: string }> = {
  auto: { edge: "shadow-[0_3px_0_#17398e]", ink: "text-kertas" },
  ask: { edge: "shadow-[0_3px_0_#b87a05]", ink: "text-tinta" },
  deny: { edge: "shadow-[0_3px_0_#7f241a]", ink: "text-kertas" },
};

type Props = { name: Action; choices: Control[]; control: Control; isHeldByLevel: boolean; onChoose: (choice: Control) => void };

// Sakelar geser: satu tuts berwarna yang berpindah di dalam alurnya. Tiap kendali selalu di kolomnya sendiri, juga bila
// salah satunya tidak tersedia, jadi beberapa sakelar bisa dipindai ke bawah. Bila terlalu sempit, alurnya tegak.
// isHeldByLevel: "Otomatis" dikunci tingkatnya.
export function ControlSwitch({ name, choices, control, isHeldByLevel, onChoose }: Props) {
  const part = 100 / choices.length;
  const place = { "--awal": `${choices.indexOf(control) * part}%`, "--panjang": `${part}%` } as CSSProperties;
  return (
    <div className="@container grid w-full grid-cols-3">
      <div
        style={{ gridColumn: `${PLACES.indexOf(choices[0]!) + 1} / span ${choices.length}` }}
        className="relative flex rounded-m bg-garis/70 p-1 pb-[7px] shadow-[inset_0_2px_3px_rgb(12_42_38/0.26)] @max-[16rem]:col-span-full! @max-[16rem]:flex-col"
      >
        <span aria-hidden className="absolute inset-x-1 top-1 bottom-[7px]">
          <span
            style={place}
            className={`absolute top-0 left-(--awal) h-full w-(--panjang) rounded-[7px] @max-[16rem]:top-(--awal) @max-[16rem]:left-0 @max-[16rem]:h-(--panjang) @max-[16rem]:w-full motion-safe:transition-[left,top] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.35,1.35,0.5,1)] ${CONTROL[control].fill} ${KEY[control].edge}`}
          />
        </span>
        {choices.map((choice) => {
          const isDisabled = choice === "auto" && isHeldByLevel;
          const { icon, label } = CONTROL[choice];
          const Icon = isDisabled ? Lock : icon;
          return (
            <label
              key={choice}
              className={`relative flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[7px] px-1 text-center @max-[20rem]:gap-1 text-sm leading-tight font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-tinta motion-safe:transition-colors ${choice === control ? KEY[choice].ink : "text-tinta-2"} ${isDisabled ? "" : "cursor-pointer not-has-checked:hover:bg-kertas/60"}`}
            >
              <input type="radio" name={name} value={choice} checked={control === choice} disabled={isDisabled} onChange={() => onChoose(choice)} className="absolute inset-0 cursor-[inherit] opacity-0" />
              <Icon size={16} strokeWidth={2} aria-hidden className={`shrink-0 ${isDisabled ? "" : "@max-[20rem]:hidden"}`} /> {label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
