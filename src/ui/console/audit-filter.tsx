import Form from "next/form";
import type { AuditQuery } from "@/domain/audit/filter";
import { TextLink } from "./link";

type Choice = { value: string; label: string };
const ACTORS: Choice[] = [
  { value: "agent", label: "Restu" },
  { value: "owner", label: "Kamu" },
  { value: "customer", label: "Pelanggan" },
  { value: "system", label: "Sistem" },
];
const FIELD = "mt-1 min-h-11 w-full min-w-0 rounded-m border border-garis-kuat bg-permukaan px-3";

// Isiannya masuk ke alamat halaman, jadi hasil saringan bisa dibuka lagi dan tombol Kembali tetap benar.
export function AuditFilter({ query: { actor, action, from, until }, actions }: { query: AuditQuery; actions: { action: string; label: string }[] }) {
  const isFiltered = [actor, action, from, until].some((value) => value !== null);
  return (
    // Kuncinya membuat isian lama ikut terhapus saat saringannya dihapus.
    <div key={[actor, action, from, until].join()} className="mt-4">
      <Form action="/audit" prefetch={false} className="grid grid-cols-2 items-end gap-3 @max-3xs:grid-cols-1 @3xl:grid-cols-[1fr_1.4fr_1fr_1fr_auto]">
        <Select name="pelaku" label="Pelaku" every="Semua pelaku" value={actor} choices={ACTORS} />
        <Select name="aksi" label="Aksi" every="Semua aksi" value={action} choices={actions.map((known) => ({ value: known.action, label: known.label }))} />
        <Day name="dari" label="Dari tanggal" value={from} />
        <Day name="sampai" label="Sampai tanggal" value={until} />
        <button type="submit" className="min-h-11 cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-4 font-semibold hover:bg-manual-lembut">
          Terapkan
        </button>
      </Form>
      {isFiltered && <TextLink href="/audit">Hapus saringan</TextLink>}
    </div>
  );
}

const Select = ({ name, label, every, value, choices }: { name: string; label: string; every: string; value: string | null; choices: Choice[] }) => (
  <label className="min-w-0 text-sm font-semibold">
    {label}
    <select name={name} defaultValue={value ?? ""} className={`${FIELD} text-base font-normal`}>
      <option value="">{every}</option>
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </select>
  </label>
);

const Day = ({ name, label, value }: { name: string; label: string; value: string | null }) => (
  <label className="min-w-0 text-sm font-semibold">
    {label}
    <input type="date" name={name} defaultValue={value ?? ""} className={`${FIELD} text-base font-normal`} />
  </label>
);
