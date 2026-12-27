import { useState, type MouseEvent, type PointerEvent } from "react";
import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { LEVEL_NAME } from "./look";
import { controlOf, type Control } from "./zones";

type Level = OwnerSettings["autonomy_level"];

const LEVELS: { level: Level; angle: number; place: string }[] = [
  { level: "pantau", angle: -62, place: "@min-[19.5rem]:col-start-1 @min-[19.5rem]:row-start-2 @min-[19.5rem]:justify-self-end" },
  { level: "dampingi", angle: 0, place: "@min-[19.5rem]:col-start-2 @min-[19.5rem]:row-start-1" },
  { level: "mandat", angle: 62, place: "@min-[19.5rem]:col-start-3 @min-[19.5rem]:row-start-2 @min-[19.5rem]:justify-self-start" },
];
const LAMP: Record<Control, string> = { auto: "#4f82ff", ask: "#f2a20c", deny: "#e2503f" };

type Props = { labelledBy: string; actions: MandateView["actions"]; settings: OwnerSettings; onChange: (level: Level) => void };

// Tingkat otonomi (PRD §5.7) sebagai kenop. Yang memilih tetap tiga tombol radionya; kenopnya jalan pintas untuk jari dan
// tetikus. Tiap lampu di pinggirnya satu aksi, dengan warna yang memegang kendalinya di tingkat itu.
export function LevelKnob({ labelledBy, actions, settings, onChange }: Props) {
  const [held, setHeld] = useState<number | null>(null); // Sudut di bawah jari, selama kenopnya dipegang.
  const current = LEVELS.find(({ level }) => level === settings.autonomy_level)!;

  function turn(event: MouseEvent<HTMLElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const angle = (Math.atan2(event.clientX - left - width / 2, top + height / 2 - event.clientY) * 180) / Math.PI;
    const [nearest] = LEVELS.toSorted((a, b) => Math.abs(a.angle - angle) - Math.abs(b.angle - angle));
    if (nearest && nearest !== current) {
      onChange(nearest.level);
      click();
    }
    return angle;
  }
  function drag(event: PointerEvent<HTMLElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) setHeld(Math.max(-74, Math.min(74, turn(event))));
  }

  return (
    <fieldset aria-labelledby={labelledBy} className="@container min-w-0">
      {/* Bila hurufnya dibesarkan sampai ketiga labelnya tidak muat mengelilingi kenop, labelnya bersusun di atasnya. */}
      <div className="grid justify-items-center gap-2 @min-[19.5rem]:grid-cols-[1fr_auto_1fr] @min-[19.5rem]:items-start @min-[19.5rem]:gap-x-1 @min-[19.5rem]:gap-y-0">
        {LEVELS.map(({ level, place }) => (
          <label
            key={level}
            className={`tombol tombol-polos tombol-kecil z-10 px-3 has-checked:translate-y-1 has-checked:bg-tinta has-checked:text-kertas has-checked:shadow-none has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-tinta ${place}`}
          >
            <input type="radio" name="autonomy_level" value={level} checked={level === current.level} onChange={() => onChange(level)} className="absolute size-px opacity-0" />
            {LEVEL_NAME[level]}
          </label>
        ))}
        <div aria-hidden onClick={turn} className="relative w-38 cursor-pointer select-none @min-[19.5rem]:col-start-2 @min-[19.5rem]:row-start-2 @min-[19.5rem]:-mt-1 lg:[@media(max-height:50rem)]:w-30">
          <Knob angle={held ?? current.angle} isHeld={held !== null} lamps={actions.map((row) => controlOf(row, settings))} />
          {/* Hanya putarannya yang bisa diseret dan menahan gulungan. Lewat pelat di sekelilingnya halamannya tetap tergulung. */}
          <span
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={drag}
            onLostPointerCapture={() => setHeld(null)}
            className="absolute inset-x-[18%] top-[18%] aspect-square cursor-grab touch-none rounded-full active:cursor-grabbing"
          />
        </div>
      </div>
    </fieldset>
  );
}

// Getaran sependek takik kenop, di ponsel yang mendukungnya.
function click() {
  if (!("vibrate" in navigator) || !navigator.userActivation.hasBeenActive) return;
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(12);
}

function Knob({ angle, isHeld, lamps }: { angle: number; isHeld: boolean; lamps: Control[] }) {
  return (
    <svg viewBox="0 0 160 164" className="w-full overflow-visible drop-shadow-[5px_8px_6px_rgb(12_42_38/0.3)]">
      <circle cx="80" cy="84" r="78" fill="#0a221f" />
      <circle cx="80" cy="80" r="78" fill="#1d4d45" />
      <path d="M14 38a78 78 0 0 1 66-36" fill="none" stroke="#7fb8ac" strokeWidth="2" strokeLinecap="round" />
      {lamps.map((control, index) => (
        <circle
          key={index}
          cx="80"
          cy="13"
          r="5"
          transform={`rotate(${-112 + (224 / (lamps.length - 1)) * index} 80 80)`}
          fill={LAMP[control]}
          stroke="#fffefa"
          strokeWidth="1.5"
          className="motion-safe:transition-[fill] motion-safe:duration-200"
        />
      ))}
      <ellipse cx="88" cy="91" rx="51" ry="50" fill="#061a17" opacity="0.4" />
      <circle cx="80" cy="82" r="50" fill="#a8652c" />
      <circle cx="80" cy="79.5" r="47" fill="#d9985a" />
      <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "80px 80px" }} className={isHeld ? "" : "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.4,1.6,0.5,1)]"}>
        <rect x="66" y="29" width="28" height="102" rx="14" fill="#a8652c" />
        <rect x="66" y="27" width="28" height="99" rx="14" fill="#e6b27a" />
        <path d="M80 36v22" stroke="#0c2a26" strokeWidth="6" strokeLinecap="round" />
      </g>
    </svg>
  );
}
