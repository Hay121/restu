import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { formatRupiah } from "@/lib/money";
import { LimitSlider } from "./limit-slider";

const times = (value: number) => `${value} kali`;
const messages = (value: number) => `${value} pesan`;
const FUSES = [
  { name: "agent_messages_per_conversation_per_hour", label: "Pesan per pelanggan dalam sejam", min: 1, max: 60, step: 1, format: messages, used: "Terbanyak satu jam ini" },
  { name: "discount_total_per_day_idr", label: "Diskon otomatis dalam sehari", min: 50_000, max: 2_000_000, step: 50_000, format: formatRupiah, used: "Hari ini" },
  { name: "refunds_per_day", label: "Refund otomatis dalam sehari", min: 1, max: 20, step: 1, format: times, used: "Hari ini" },
  { name: "bulk_recipients_per_day", label: "Pesan massal dalam sehari", min: 1, max: 200, step: 1, format: messages, used: "Hari ini" },
  { name: "runs_per_day", label: "Restu bekerja dalam sehari", min: 10, max: 1_000, step: 10, format: times, used: "Hari ini" },
] as const;

type Props = Pick<MandateView, "usage" | "blown"> & { settings: OwnerSettings; onChange: (settings: OwnerSettings) => void };

// Sekring kaca: panjang tabungnya batasnya, dan kawat yang menyala sebanyak yang sudah terpakai. Aksi yang memutuskannya tidak
// jadi dikerjakan, jadi pemakaian sekring yang putus berhenti di batasnya.
export function Fuses({ settings, usage, blown, onChange }: Props) {
  return (
    <section aria-labelledby="sekring" className="pelat grid gap-x-8 gap-y-6 rounded-l px-6 py-7 text-kertas @xl:grid-cols-2 @3xl:grid-cols-3 @3xl:px-8">
      <div>
        <h2 id="sekring" className="scroll-mt-8 text-xl font-extrabold">
          Sekring
        </h2>
        <p className="mt-1.5 text-sm">
          Begitu satu batas ini terlewati, Restu berhenti di seluruh toko sampai kamu menyalakannya lagi. Diskon dan refund yang kamu setujui sendiri tidak dihitung. Pesan massal tetap dihitung.
        </p>
        {blown && <p className="mt-3 rounded-s bg-tunggu-isi px-3 py-2 text-sm font-bold text-tinta">{blown.reason} Restu berhenti sampai kamu menekan Nyalakan lagi.</p>}
      </div>
      {FUSES.map(({ name, label, min, max, step, format, used }) => {
        const limit = settings.breaker[name];
        const total = usage[name];
        const isBlown = blown?.fuse === name;
        const isOver = total > limit;
        return (
          <div key={name} className="flex flex-col justify-end">
            <LimitSlider label={label} value={limit} min={min} max={max} step={step} text={format(limit)} onChange={(value) => onChange({ ...settings, breaker: { ...settings.breaker, [name]: value } })}>
              <GlassFuse heat={total / limit} isBroken={isBlown || isOver} />
            </LimitSlider>
            <p className={`text-sm ${isBlown || isOver ? "font-bold text-tunggu-isi" : "text-tinta-pudar"}`}>
              {isBlown && "Sekring ini putus. "}
              {used}: {format(total)}
              {isOver && ". Sudah melewati batas ini."}
            </p>
          </div>
        );
      })}
    </section>
  );
}

// heat: bagian dari batasnya yang sudah terpakai.
const GlassFuse = ({ heat, isBroken }: { heat: number; isBroken: boolean }) => (
  <span className="absolute inset-0 flex items-center">
    <span className="tutup-sekring z-10 h-9 w-4 shrink-0 rounded-l-s" />
    <span className="kaca-sekring relative -mx-0.5 h-7 min-w-0 grow">
      {isBroken ? (
        <>
          <span className="absolute top-1/2 left-0 h-[5px] w-2/5 -translate-y-1/2 rotate-6 rounded-r-full bg-tunggu-isi" />
          <span className="absolute top-1/2 right-0 h-[5px] w-2/5 -translate-y-1/2 rotate-6 rounded-l-full bg-tunggu-isi" />
        </>
      ) : (
        <>
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-tinta-pudar/70" />
          <span style={{ width: `${heat * 100}%` }} className="absolute top-1/2 left-0 h-[5px] -translate-y-1/2 rounded-r-full bg-tunggu-isi" />
        </>
      )}
    </span>
    <span className="tutup-sekring z-10 h-9 w-7 shrink-0 rounded-r-s" />
  </span>
);
