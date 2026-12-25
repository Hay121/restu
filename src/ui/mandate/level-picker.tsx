import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { LEVEL_NAME, LOOK } from "./look";
import { controlOf } from "./zones";

type Level = OwnerSettings["autonomy_level"];

const LEVELS: { level: Level; text: string }[] = [
  { level: "pantau", text: "Restu hanya membaca dan menyiapkan. Setiap aksi, termasuk membalas pelanggan, menunggu restumu." },
  { level: "dampingi", text: "Restu membalas pelanggan sendiri. Pesanan, diskon, tagihan, dan refund menunggu restumu." },
  { level: "mandat", text: "Restu bekerja sendiri di dalam batas di bawah ini, dan bertanya untuk yang di luarnya." },
];

type Props = { actions: MandateView["actions"]; settings: OwnerSettings; onChange: (level: Level) => void };

// Tingkat otonomi (PRD §5.7). Bilah kecilnya menunjukkan siapa yang memegang tiap aksi bila tingkat itu dipilih.
export function LevelPicker({ actions, settings, onChange }: Props) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-xl font-bold">Seberapa bebas Restu bekerja</legend>
      <div className="mt-4 grid gap-3 @2xl:grid-cols-3">
        {LEVELS.map(({ level, text }) => {
          const controls = actions.map((action) => controlOf(action, { ...settings, autonomy_level: level }));
          const automatic = controls.filter((control) => control === "auto").length;
          return (
            <label
              key={level}
              className="flex cursor-pointer flex-col rounded-m border border-garis-kuat bg-permukaan p-4 has-checked:border-tinta has-checked:outline-2 has-checked:outline-tinta has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-tinta"
            >
              <span className="flex items-center gap-2 text-lg font-semibold">
                <input type="radio" name="autonomy_level" value={level} checked={settings.autonomy_level === level} onChange={() => onChange(level)} className="size-5 accent-tinta outline-none" />
                {LEVEL_NAME[level]}
              </span>
              <span className="mt-2 text-sm text-tinta-2">{text}</span>
              <span className="mt-auto pt-4 text-sm">
                <span aria-hidden className="mb-1.5 flex gap-0.5">
                  {controls.map((control, index) => (
                    <span key={index} className={`h-1.5 flex-1 rounded-full ${LOOK[control].fill}`} />
                  ))}
                </span>
                {automatic === 0 ? "Tidak ada aksi yang otomatis" : `${automatic} dari ${actions.length} aksi bisa otomatis`}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
