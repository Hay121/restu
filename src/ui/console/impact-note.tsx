import type { Both, Impact } from "@/agent/console/impact";
import { formatRoughly } from "@/lib/time";

const MINUTE_MS = 60_000;
const NOTHING = "belum ada";
const COLUMNS = { today: "Hari ini", week: "7 hari" };

// Di tempat yang sempit, angkanya turun ke bawah namanya dan menyebut kolomnya sendiri. Perannya ditulis lagi, seperti di
// AuditTable.
const VALUE =
  "py-1 pl-4 text-right font-semibold whitespace-nowrap tabular-nums @max-xs:block @max-xs:p-0 @max-xs:text-left @max-xs:whitespace-normal @max-xs:before:font-normal @max-xs:before:text-tinta-2 @max-xs:before:content-[attr(data-kolom)]";

// Dasbor Dampak (PRD §7.5 S2). Perkiraan waktunya tidak pernah tampil tanpa anggapan menitnya (PRD §12.1).
export function ImpactNote({ impact: { orders, steps, savedMinutes, decided, medianMs, held } }: { impact: Impact }) {
  const done = steps.filter(({ week }) => week > 0);
  if (orders.week.total + done.length + decided.week + held.week === 0) {
    return <p className="mt-1 text-tinta-2">Belum ada yang bisa dihitung. Angkanya muncul setelah Restu melayani pelanggan di toko ini.</p>;
  }
  return (
    <div className="mt-2 rounded-m border border-garis bg-permukaan px-4 py-3">
      <table role="table" className="w-full @max-xs:block">
        <caption className="sr-only">Dampak Restu hari ini dan 7 hari terakhir</caption>
        <thead role="rowgroup" className="@max-xs:sr-only">
          <tr role="row" className="text-right text-sm text-tinta-2">
            <td role="cell" />
            <th role="columnheader" scope="col" className="pl-4 font-normal">{COLUMNS.today}</th>
            <th role="columnheader" scope="col" className="pl-4 font-normal">{COLUMNS.week}</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="@max-xs:block">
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
              <div key={label} className="flex justify-between gap-x-3 @max-xs:flex-wrap">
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
  <tr role="row" className="align-baseline @max-xs:block @max-xs:py-1">
    <th role="rowheader" scope="row" className="py-1 text-left font-normal @max-xs:block @max-xs:p-0">{label}</th>
    <td role="cell" data-kolom={`${COLUMNS.today}: `} className={VALUE}>{show(values.today)}</td>
    <td role="cell" data-kolom={`${COLUMNS.week}: `} className={VALUE}>{show(values.week)}</td>
  </tr>
);
