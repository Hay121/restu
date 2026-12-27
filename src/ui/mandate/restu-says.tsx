import type { OwnerSettings } from "@/agent/mandate/view";
import { Restu, type Mood } from "@/ui/art/restu";
import { CONTROL } from "@/ui/control";
import { readBack } from "./read-back";
import { holderOf, type ActionRow } from "./zones";

const PARTS = [
  { control: "auto", opening: "Kukerjakan sendiri", conjunction: "dan" },
  { control: "ask", opening: "Kutanyakan dulu", conjunction: "dan" },
  { control: "deny", opening: "Tidak pernah", conjunction: "atau" },
] as const;
const LEVEL: Record<OwnerSettings["autonomy_level"], { mood: Mood; text: string }> = {
  pantau: { mood: "asking", text: "Restu hanya membaca dan menyiapkan." },
  dampingi: { mood: "calm", text: "Restu hanya boleh membalas pelanggan." },
  mandat: { mood: "happy", text: "Restu bekerja sendiri di dalam batasmu." },
};

type Props = { actions: ActionRow[]; settings: OwnerSettings; saved: OwnerSettings; ownerName?: string; isPaused: boolean };

// Restu memegang papan berisi aturannya dan mengulanginya selagi diatur, jadi pemilik mendengar akibatnya sebelum
// menyimpan. Yang berbeda dari simpanan terakhir diberi tanda.
export function RestuSays({ actions, settings, saved, ownerName, isPaused }: Props) {
  const said = readBack(actions, settings);
  const before = readBack(actions, saved);
  const automatic = actions.filter((row) => holderOf(row, settings) === "auto").length;
  const { mood, text } = LEVEL[automatic === 0 ? "pantau" : settings.autonomy_level];
  return (
    <div className="@container isolate">
      <p className="pb-26 @min-[15rem]:min-h-25 @min-[15rem]:pr-32 @min-[15rem]:pb-0">
        {isPaused ? "Restu sedang berhenti. Aturan ini berlaku lagi begitu kamu menyalakannya." : `${text} ${automatic === 0 ? "Tidak ada aksi yang otomatis." : `${automatic} dari ${actions.length} aksi bisa otomatis.`}`}
      </p>
      <div className="relative rounded-l bg-kertas px-5 py-4 shadow-kertas">
        <Restu mood={isPaused ? "asleep" : mood} className="absolute right-2 bottom-full -z-10 -mb-27 h-52" />
        <Hand className="right-30" /> <Hand className="right-4" />
        <p className="text-lg font-extrabold">Kuulangi ya{ownerName && `, ${ownerName}`}.</p>
        {PARTS.map(({ control, opening, conjunction }) => {
          const { icon: Icon, text: ink } = CONTROL[control];
          return (
            <p key={control} className="mt-2 text-sm">
              <b className={`font-extrabold ${ink}`}>
                <Icon size={17} strokeWidth={2} aria-hidden className="mr-1 inline-block -translate-y-px" />
                {opening}:
              </b>{" "}
              {said[control].length === 0 && "tidak ada."}
              {said[control].map((phrase, index, { length }) => (
                <span key={phrase}>
                  {index > 0 && (index < length - 1 ? ", " : length > 2 ? `, ${conjunction} ` : ` ${conjunction} `)}
                  <span className={before[control].includes(phrase) ? "" : "-mr-0.5 rounded-s bg-garis box-decoration-clone px-0.5 font-bold"}>{phrase}</span>
                  {index === length - 1 && "."}
                </span>
              ))}
            </p>
          );
        })}
      </div>
    </div>
  );
}

const Hand = ({ className }: { className: string }) => <span aria-hidden className={`absolute -top-2 h-4.5 w-7 rounded-full bg-[#e0a568] shadow-[inset_0_-3px_0_#c78746] ${className}`} />;
