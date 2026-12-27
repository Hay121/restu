import { ChevronRight, ShieldAlert } from "lucide-react";
import type { AuditEntry } from "@/domain/audit/entry";
import type { AuditCheck, AuditProblem } from "@/domain/audit/verify";
import { formatClock, formatLongDay, formatStamp } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { Printout } from "@/ui/paper/printout";
import { Unbroken } from "@/ui/unbroken";
import { actorLook } from "./actor";
import { ChainLink, linkOf, type LinkState } from "./audit-link";
import type { Forgery } from "./forge";
import { ConsoleLink } from "./link";
import { placeOf } from "./place";

const COLUMNS = ["No.", "Waktu", "Pelaku", "Aksi", "Tentang", "Ringkasan"];
const ACTOR: Record<AuditEntry["actor"], string> = { agent: "Restu", owner: "Kamu", customer: "Pelanggan", system: "Sistem" };
const ENTITY: Record<string, string> = { approval: "Kotak Restu", run: "Jejak", mandate: "Batas Kuasa", owner_note: "Batas Kuasa", file: "Katalog" };
const BROKEN: Partial<Record<AuditProblem["kind"], string>> = {
  changed: "Isinya tidak cocok dengan kodenya",
  unlinked: "Tidak menyambung ke catatan sebelumnya",
  unchained: "Ditulis tanpa rantai",
};

// Tiap baris ditata sebagai satu catatan yang dibaca, bukan deretan kolom. Perannya ditulis lagi, karena sebagian peramban
// berhenti menganggapnya tabel begitu tampilannya diganti. Urutannya dari yang paling sempit: ponsel yang hurufnya dibesarkan,
// ponsel kecil, ponsel biasa, lalu layar lebar.
const ROW = [
  "group relative -mx-2 grid gap-x-2.5 px-2 py-3 text-sm @lg:gap-x-4",
  "grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'mata_waktu''pelaku_pelaku''aksi_aksi''isi_isi''tentang_tentang']",
  "@3xs:grid-cols-[3rem_minmax(0,1fr)_auto] @3xs:[grid-template-areas:'mata_pelaku_waktu''mata_aksi_aksi''mata_isi_isi''mata_tentang_tentang']",
  "@[19rem]:[grid-template-areas:'mata_pelaku_waktu''mata_aksi_tentang''mata_isi_isi']",
  "@lg:grid-cols-[3rem_minmax(0,1fr)_auto_2.75rem]",
].join(" ");
const WIDE = "@lg:[grid-template-areas:'mata_aksi_pelaku_waktu''mata_isi_tentang_tentang']";
const WIDE_SHORT = "@lg:[grid-template-areas:'mata_aksi_pelaku_waktu''mata_aksi_tentang_tentang']"; // Tanpa ringkasan di bawah aksinya.

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

// "Tagihan dibuat" di atas "Tagihan KTH-1016 sebesar Rp204.000 dibuat" hanya mengulang, jadi ringkasannya saja yang ditulis.
function isRepeated({ label, summary }: AuditEntry): boolean {
  const words = wordsOf(summary);
  return wordsOf(label).every((word) => words.includes(word));
}

type Props = { entries: AuditEntry[]; caption?: string; check?: AuditCheck | null; forgery?: Forgery | null };

// caption: berapa catatannya. check: hasil pemeriksaan rantainya, bila sudah diperiksa. forgery: yang diganti di
// catatan yang dicontohkan diubah orang.
export const AuditTable = ({ entries, caption, check = null, forgery = null }: Props) => (
  <Printout className="@container isolate -mx-4 sm:mx-0">
    <table role="table" className="block w-full">
      <thead role="rowgroup" className="sr-only">
        <tr role="row">
          {COLUMNS.map((name) => (
            <th key={name} role="columnheader" scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block">
        {entries.flatMap((entry, index) => {
          const day = formatLongDay(entry.createdAt), above = entries[index - 1];
          const row = <AuditRow key={entry.id} entry={entry} next={entries[index + 1]} order={index} state={linkOf(entry, check)} problem={check?.problem?.kind} forgery={forgery} />;
          return above && formatLongDay(above.createdAt) === day ? [row] : [<DayRow key={day} day={day} caption={above ? undefined : caption} />, row];
        })}
      </tbody>
    </table>
  </Printout>
);

// Lipatan kertasnya: catatan hari lain dimulai di lembar berikutnya.
const DayRow = ({ day, caption }: { day: string; caption?: string }) => (
  <tr role="row" className="-mx-(--jarak-tepi) flex flex-wrap items-baseline justify-between gap-x-4 border-t-2 border-dashed border-arsip-garis bg-arsip px-(--jarak-tepi) pt-3 pb-2.5 first:border-t-0 first:pt-0">
    <th role="rowheader" scope="row" className="text-left text-base font-extrabold">
      {day}
    </th>
    {caption && (
      <td role="cell" className="text-sm font-semibold text-arsip-teks">
        {caption}
      </td>
    )}
  </tr>
);

type RowProps = { entry: AuditEntry; next: AuditEntry | undefined; order: number; state: LinkState; problem: AuditProblem["kind"] | undefined; forgery: Forgery | null };

function AuditRow({ entry, next, order, state, problem, forgery }: RowProps) {
  const { createdAt, actor, label, summary } = entry;
  const { icon: Icon, tone, label: how } = actorLook(entry);
  const clock = formatClock(createdAt), isShort = isRepeated(entry), isBroken = state === "broken";
  const words =
    isBroken && forgery ? (
      <>
        <Unbroken text={forgery.head} />
        <s className="font-medium text-tinta-2">{forgery.was}</s> <span className="rounded-s bg-tolak-lembut px-1 font-bold text-tolak">{forgery.now}</span>
        <Unbroken text={forgery.tail} />
      </>
    ) : (
      <Unbroken text={summary} />
    );
  return (
    <tr role="row" className={`${ROW} ${isShort && !isBroken ? WIDE_SHORT : WIDE} ${isBroken ? "bg-kertas shadow-[inset_4px_0_0_var(--color-tolak)]" : "even:bg-arsip-tua"} has-[a]:hover:bg-kertas`}>
      <td role="cell" className="relative flex items-start [grid-area:mata] @3xs:justify-center">
        <ChainLink seq={entry.seq} nextSeq={next?.seq} order={order} state={state} />
      </td>
      <td role="cell" className="text-right text-arsip-teks tabular-nums [grid-area:waktu]">
        <time dateTime={createdAt.toISOString()}>
          <span className="sr-only">{formatStamp(createdAt).replace(clock, "")}</span>
          {clock}
        </time>
      </td>
      <td role="cell" className="font-semibold text-arsip-teks [grid-area:pelaku] @lg:justify-self-end">
        <span className="flex items-center gap-1.5 @3xs:whitespace-nowrap">
          <Icon size={17} strokeWidth={2} className={`shrink-0 ${tone}`} aria-hidden />
          {ACTOR[actor]}
          {actor === "agent" && `, ${how.toLowerCase()}`}
        </span>
      </td>
      <td role="cell" className="text-base leading-snug font-bold wrap-anywhere [grid-area:aksi]">
        {isShort ? words : <Unbroken text={label} />}
      </td>
      <td role="cell" className="font-semibold [grid-area:tentang] @[19rem]:max-w-40 @[19rem]:justify-self-end @[19rem]:text-right wrap-anywhere @lg:max-w-64">
        <Subject {...entry} />
      </td>
      <td role="cell" className={`wrap-anywhere text-arsip-teks [grid-area:isi] ${isShort && !isBroken ? "@lg:[grid-area:aksi] @lg:self-end" : ""}`}>
        {!isShort && words}
        {isBroken && problem && (
          <span className="mt-1 flex items-center gap-1.5 font-bold text-tolak">
            <ShieldAlert size={17} strokeWidth={2} className="shrink-0" aria-hidden /> {BROKEN[problem]}
          </span>
        )}
      </td>
    </tr>
  );
}

// Tautannya melebar ke seluruh baris, supaya mudah ditekan.
function Subject(entry: AuditEntry) {
  const href = placeOf(entry);
  const name = entry.orderCode ?? entry.customerName ?? ENTITY[entry.entityType] ?? "Toko";
  if (!href) return <span className="text-arsip-teks">{name}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      {name === entry.customerName && (
        <span className="contents [&>*]:size-6 [&>*]:text-[0.625rem]">
          <Avatar name={name} size="s" />
        </span>
      )}
      <span className="min-w-0">
        <ConsoleLink href={href} className="py-1 underline-offset-4 outline-none group-hover:underline after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3">
          {name}
        </ConsoleLink>
      </span>
      <ChevronRight size={16} strokeWidth={2.4} className="shrink-0 text-arsip-teks" aria-hidden />
    </span>
  );
}
