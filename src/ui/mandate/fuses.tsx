import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { formatRupiah } from "@/lib/money";
import { Slider } from "./slider";

const times = (value: number) => `${value} kali`;
const messages = (value: number) => `${value} pesan`;
const FUSES = [
  { name: "agent_messages_per_conversation_per_hour", label: "Pesan ke satu pelanggan dalam satu jam", min: 1, max: 60, step: 1, format: messages, used: "Terbanyak satu jam ini" },
  { name: "discount_total_per_day_idr", label: "Jumlah diskon otomatis dalam sehari", min: 50_000, max: 2_000_000, step: 50_000, format: formatRupiah, used: "Hari ini" },
  { name: "refunds_per_day", label: "Refund otomatis dalam sehari", min: 1, max: 20, step: 1, format: times, used: "Hari ini" },
  { name: "bulk_recipients_per_day", label: "Pesan massal dalam sehari", min: 1, max: 200, step: 1, format: messages, used: "Hari ini" },
  { name: "runs_per_day", label: "Restu bekerja dalam sehari", min: 10, max: 1_000, step: 10, format: times, used: "Hari ini" },
] as const;

type Props = { settings: OwnerSettings; saved: MandateView; onChange: (settings: OwnerSettings) => void };

export function Fuses({ settings, saved, onChange }: Props) {
  return (
    <section aria-labelledby="sekring">
      <h2 id="sekring" className="text-xl font-bold">
        Sekring
      </h2>
      <p className="mt-1 max-w-2xl">
        Pengaman bila Restu bekerja jauh di luar kebiasaan. Begitu satu batas ini terlewati, Restu berhenti di seluruh toko sampai kamu menyalakannya lagi. Diskon dan refund yang kamu setujui
        sendiri tidak dihitung. Pesan massal tetap dihitung, karena selalu kamu setujui dulu.
      </p>
      <ul className="mt-4">
        {FUSES.map(({ name, used, format, ...range }) => (
          <li key={name} className="border-t border-garis pt-4 pb-3">
            <Slider
              {...range}
              value={settings.breaker[name]}
              saved={saved.settings.breaker[name]}
              format={format}
              onChange={(value) => onChange({ ...settings, breaker: { ...settings.breaker, [name]: value } })}
            />
            <p className="text-sm text-tinta-2">
              {used}: {format(saved.usage[name])}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
