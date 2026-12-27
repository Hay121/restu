import { Bot, Cog, Layers, MessageCircle, SlidersHorizontal, User, type LucideIcon } from "lucide-react";
import Form from "next/form";
import type { AuditEntry } from "@/domain/audit/entry";
import { auditAddress, type AuditQuery } from "@/domain/audit/filter";
import { addHours, formatDate, formatIsoDate, startOfDate } from "@/lib/time";
import { FilterFold } from "./filter-fold";
import { ConsoleLink } from "./link";
import { PendingIcon } from "./pending-icon";

const ACTORS: { value: AuditEntry["actor"]; label: string; icon: LucideIcon }[] = [
  { value: "agent", label: "Restu", icon: Bot },
  { value: "owner", label: "Kamu", icon: User },
  { value: "customer", label: "Pelanggan", icon: MessageCircle },
  { value: "system", label: "Sistem", icon: Cog },
];

// Rentang yang paling sering dicari, dihitung mundur dari hari ini.
const RANGES = [
  { label: "Hari ini", from: 0, until: 0 },
  { label: "Kemarin", from: 1, until: 1 },
  { label: "7 hari terakhir", from: 6, until: 0 },
];

type Props = {
  query: AuditQuery;
  actions: { action: string; label: string }[];
  today: string; // Tanggal WIB, misalnya 2026-12-25.
  children?: React.ReactNode;
};

// Pelakunya cukup disentuh, selebihnya diisi di formulir yang terlipat. Semuanya masuk ke alamat halaman, jadi hasil saringan
// bisa dibuka lagi dan tombol Kembali tetap benar. Gulungannya tidak dipindah, karena hasilnya persis di bawahnya.
// children: tombol lain di sebelah tombol saringannya.
export function AuditFilter({ query, actions, today, children }: Props) {
  const { actor, action, from, until } = query;
  const chosen = [actions.find((known) => known.action === action)?.label, daysOf(query)].filter(Boolean).join(", ");
  const addressOf = (chosen: Partial<AuditQuery>) => auditAddress("/audit", { ...query, ...chosen, before: null });
  const daysAgo = (count: number) => formatIsoDate(addHours(startOfDate(today), -24 * count));
  return (
    <div className="grid grid-cols-1 gap-2.5">
      <nav aria-label="Pelaku">
        <ul className="flex flex-wrap gap-1 rounded-m bg-tinta/12 p-1">
          <Actor href={addressOf({ actor: null })} icon={Layers} isCurrent={actor === null}>
            Semua<span className="sr-only"> pelaku</span>
          </Actor>
          {ACTORS.map(({ value, label, icon }) => (
            <Actor key={value} href={addressOf({ actor: value })} icon={icon} isCurrent={actor === value}>
              {label}
            </Actor>
          ))}
        </ul>
      </nav>
      <div className="flex flex-wrap items-start gap-2.5">
        <FilterFold
          fields={[action, from, until].join()}
          address={addressOf({})}
          label={
            <>
              <SlidersHorizontal size={17} strokeWidth={2} className="shrink-0" aria-hidden />
              <span className={chosen && "sr-only"}>Aksi dan tanggal</span>
              {chosen && <span className="first-letter:uppercase">{chosen}</span>}
            </>
          }
        >
          <Form action="/audit" prefetch={false} scroll={false} className="@container mt-2 bg-kertas p-4 shadow-kertas">
            <ul className="mb-3 flex flex-wrap gap-2">
              {RANGES.map(({ label, ...range }) => {
                const days = { from: daysAgo(range.from), until: daysAgo(range.until) };
                return (
                  <li key={label} className="grow">
                    <ConsoleLink
                      href={addressOf(days)}
                      scroll={false}
                      aria-current={days.from === from && days.until === until ? "true" : undefined}
                      className="tombol tombol-polos tombol-kecil w-full px-3 text-sm aria-[current]:bg-tinta aria-[current]:text-kertas"
                    >
                      {label}
                    </ConsoleLink>
                  </li>
                );
              })}
            </ul>
            <div className="grid grid-cols-1 gap-3 @2xs:grid-cols-2">
              {actor && <input type="hidden" name="pelaku" value={actor} />}
              <label className="text-sm font-bold @2xs:col-span-2">
                Aksi
                <select name="aksi" defaultValue={action ?? ""} className="isian mt-1 w-full text-base font-medium">
                  <option value="">Semua aksi</option>
                  {actions.map((known) => (
                    <option key={known.action} value={known.action}>
                      {known.label}
                    </option>
                  ))}
                </select>
              </label>
              <Day name="dari" label="Dari tanggal" value={from} />
              <Day name="sampai" label="Sampai tanggal" value={until} />
            </div>
            <button type="submit" className="tombol tombol-kecil mt-4 w-full">
              Terapkan
            </button>
          </Form>
        </FilterFold>
        {children}
        {/* Pelakunya cukup dikembalikan lewat Semua. */}
        {chosen && (
          <ConsoleLink href="/audit" scroll={false} className="flex min-h-11 w-fit items-center font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]">
            Hapus saringan
          </ConsoleLink>
        )}
      </div>
    </div>
  );
}

const Actor = ({ href, icon: Icon, isCurrent, children }: { href: string; icon: LucideIcon; isCurrent: boolean; children: React.ReactNode }) => (
  <li className="grow">
    <ConsoleLink
      href={href}
      scroll={false}
      aria-current={isCurrent ? "true" : undefined}
      className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[7px] px-1 text-center text-sm leading-tight font-semibold not-aria-[current]:hover:bg-kertas/35 aria-[current]:bg-kertas aria-[current]:font-extrabold aria-[current]:shadow-kertas"
    >
      <PendingIcon>
        <Icon size={20} strokeWidth={1.9} aria-hidden />
      </PendingIcon>
      <span>{children}</span>
    </ConsoleLink>
  </li>
);

// Rentang tanggal yang dipakai, atau null.
function daysOf({ from, until }: AuditQuery): string | null {
  const [first, last] = [from, until].map((day) => day && formatDate(startOfDate(day)));
  if (first && last) return first === last ? first : `${first} sampai ${last}`;
  return first ? `sejak ${first}` : last ? `sampai ${last}` : null;
}

const Day = ({ name, label, value }: { name: string; label: string; value: string | null }) => (
  <label className="min-w-0 text-sm font-bold">
    {label}
    <input type="date" name={name} defaultValue={value ?? ""} className="isian mt-1 w-full min-w-0 px-2! text-base font-medium" />
  </label>
);
