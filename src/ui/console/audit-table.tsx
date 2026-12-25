import type { AuditEntry } from "@/domain/audit/entry";
import { formatStamp } from "@/lib/time";
import { actorLook } from "./actor";
import { ConsoleLink } from "./link";
import { placeOf } from "./place";

const COLUMNS = ["No.", "Waktu", "Pelaku", "Aksi", "Tentang", "Ringkasan"];
const ACTOR: Record<AuditEntry["actor"], string> = { agent: "Restu", owner: "Kamu", customer: "Pelanggan", system: "Sistem" };
const ENTITY: Record<string, string> = { approval: "Kotak Restu", run: "Jejak", mandate: "Batas Kuasa", owner_note: "Batas Kuasa", file: "Katalog" };

// Di layar sempit tiap baris tabel ditata menjadi satu butir daftar. Perannya ditulis lagi, karena sebagian peramban
// berhenti menganggapnya tabel begitu tampilannya diganti.
const ROW =
  "group relative grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-2 px-4 py-3 [grid-template-areas:'aksi_tentang_tentang''isi_isi_isi''pelaku_nomor_waktu'] @max-3xs:grid-cols-1 @max-3xs:[grid-template-areas:'aksi''tentang''isi''pelaku''nomor''waktu'] @3xl:table-row";
const CELL = "@3xl:table-cell @3xl:px-3 @3xl:py-2.5 @3xl:align-top";

export const AuditTable = ({ entries }: { entries: AuditEntry[] }) => (
  <div className="mt-3 rounded-m border border-garis bg-permukaan">
    <table role="table" className="block w-full text-sm @3xl:table">
      <thead role="rowgroup" className="sr-only @3xl:not-sr-only @3xl:table-header-group">
        <tr role="row">
          {COLUMNS.map((name) => (
            <th key={name} role="columnheader" scope="col" className="border-b border-garis px-3 py-2 text-left font-semibold text-tinta-2">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block divide-y divide-garis @3xl:table-row-group">
        {entries.map((entry) => (
          <AuditRow key={entry.id} entry={entry} />
        ))}
      </tbody>
    </table>
  </div>
);

function AuditRow({ entry }: { entry: AuditEntry }) {
  const { seq, createdAt, actor, label, summary } = entry;
  const { icon: Icon, tone, label: how } = actorLook(entry);
  return (
    <tr role="row" className={ROW}>
      <td role="cell" className={`text-tinta-2 tabular-nums [grid-area:nomor] ${CELL}`}>
        {seq === null ? (
          "Tanpa nomor"
        ) : (
          <>
            <span className="@3xl:hidden">No. </span>
            {seq}
          </>
        )}
      </td>
      <td role="cell" className={`text-tinta-2 tabular-nums [grid-area:waktu] @3xl:whitespace-nowrap ${CELL}`}>
        <time dateTime={createdAt.toISOString()}>{formatStamp(createdAt)}</time>
      </td>
      <td role="cell" className={`[grid-area:pelaku] @3xl:whitespace-nowrap ${CELL}`}>
        <span className={`flex items-center gap-1 ${tone}`}>
          <Icon size={16} strokeWidth={1.75} className="shrink-0" aria-hidden />
          {ACTOR[actor]}
          {actor === "agent" && `, ${how.toLowerCase()}`}
        </span>
      </td>
      <td role="cell" className={`font-semibold [grid-area:aksi] ${CELL}`}>
        {label}
      </td>
      <td role="cell" className={`max-w-40 text-right [grid-area:tentang] @max-3xs:text-left @3xl:w-36 @3xl:text-left ${CELL}`}>
        <Subject {...entry} />
      </td>
      <td role="cell" className={`[grid-area:isi] ${CELL}`}>
        {summary}
      </td>
    </tr>
  );
}

// Tautannya melebar ke seluruh baris, supaya mudah ditekan.
function Subject(entry: AuditEntry) {
  const href = placeOf(entry);
  const name = entry.orderCode ?? entry.customerName ?? ENTITY[entry.entityType] ?? "Toko";
  if (!href) return <>{name}</>;
  return (
    <ConsoleLink href={href} className="underline-offset-4 group-hover:underline after:absolute after:inset-0">
      {name}
    </ConsoleLink>
  );
}
