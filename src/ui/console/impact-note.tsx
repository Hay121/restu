import type { Both, Impact } from "@/agent/console/impact";
import { formatRoughly } from "@/lib/time";

const MINUTE_MS = 60_000;
const NOTHING = "belum ada";
const VALUE = "py-1 pl-4 text-right font-semibold whitespace-nowrap tabular-nums";

// Dasbor Dampak (PRD §7.5 S2). Perkiraan waktunya tidak pernah tampil tanpa anggapan menitnya (PRD §12.1).
export function ImpactNote({ impact: { orders, steps, savedMinutes, decided, medianMs, held } }: { impact: Impact }) {
  const done = steps.filter(({ week }) => week > 0);
  if (orders.week.total + done.length + decided.week + held.week === 0) {
    return <p className="mt-1 text-tinta-2">Belum ada yang bisa dihitung. Angkanya muncul setelah Restu melayani pelanggan di toko ini.</p>;
  }
  return (
    <div className="mt-2 rounded-m border border-garis bg-permukaan px-4 py-3">
      <table className="w-full">
        <caption className="sr-only">Dampak Restu hari ini dan 7 hari terakhir</caption>
        <thead>
          <tr className="text-right text-sm text-tinta-2">
            <td />
            <th scope="col" className="pl-4 font-normal">Hari ini</th>
            <th scope="col" className="pl-4 font-normal">7 hari</th>
          </tr>
        </thead>
        <tbody>
          <Row label="Pesanan selesai tanpa kamu" values={orders} show={({ total, alone }) => (total > 0 ? `${alone} dari ${total}` : NOTHING)} />
          <Row label="Perkiraan waktu yang dihemat" values={savedMinutes} show={(minutes) => (minutes > 0 ? formatRoughly(minutes * MINUTE_MS) : NOTHING)} />
          <Row label="Restu yang kamu putuskan" values={decided} show={String} />
          <Row label="Median waktu memutuskan" values={medianMs} show={(ms) => (ms === null ? NOTHING : formatRoughly(ms))} />
          <Row label="Permintaan ditahan aturan" values={held} show={String} />
        </tbody>
      </table>
      {done.length > 0 && (
        <div className="mt-3 border-t border-dashed border-garis-kuat pt-3 text-sm text-tinta-2">
          <p>Dari mana perkiraan 7 harinya:</p>
          <dl className="mt-1 grid gap-0.5">
            {done.map(({ label, minutes, week }) => (
              <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt>
                <dd className="shrink-0 tabular-nums">
                  {week} × {minutes} menit
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2">Menitnya masih anggapan bila kamu mengerjakannya sendiri, belum diukur. Waktumu memutuskan restu belum dikurangkan.</p>
        </div>
      )}
    </div>
  );
}

const Row = <T,>({ label, values, show }: { label: string; values: Both<T>; show: (value: T) => string }) => (
  <tr className="align-baseline">
    <th scope="row" className="py-1 text-left font-normal">{label}</th>
    <td className={VALUE}>{show(values.today)}</td>
    <td className={VALUE}>{show(values.week)}</td>
  </tr>
);
