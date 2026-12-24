"use client";

import { useId } from "react";
import type { ApprovalForm } from "@/db/schema";
import { formatRupiah } from "@/lib/money";

type NumberForm = Extract<ApprovalForm, { value: number }>;
type Props = { form: NumberForm; value: number; onChange: (value: number) => void };

export const isWithinLimit = ({ max }: NumberForm, value: number) => value >= 1 && value <= max;

// Isian yang boleh diubah pemilik sebelum menyetujui. Batasnya diperiksa lagi di server.
export const EditField = (props: Props) => (props.form.field === "percent" ? <Percent {...props} /> : <Amount {...props} />);

const LABEL = "mt-3 block text-sm font-semibold";

// scroll-mb: tombol yang menempel di dasar kartu tidak boleh menutupi isiannya.
const Percent = ({ form, value, onChange }: Props) => (
  <label className={LABEL}>
    Diskon {value}%
    <input
      type="range"
      autoFocus
      min={1}
      max={form.max}
      value={value}
      aria-valuetext={`${value} persen`}
      onChange={(event) => onChange(event.target.valueAsNumber)}
      className="mt-1 block min-h-11 w-full scroll-mb-44 cursor-pointer accent-tinta"
    />
  </label>
);

// Yang diketik hanya angkanya; titik ribuannya terbaca di label dan di tombol, supaya kursornya tidak melompat.
function Amount({ form, value, onChange }: Props) {
  const id = useId();
  return (
    <>
      <label className={LABEL}>
        Dikembalikan {formatRupiah(value)}
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={12}
          value={value || ""}
          aria-invalid={!isWithinLimit(form, value)}
          aria-describedby={id}
          onChange={(event) => onChange(Number(event.target.value.replaceAll(/\D/g, "")))}
          className="mt-1 block min-h-11 w-full scroll-mb-52 rounded-m border border-garis-kuat bg-permukaan px-3 font-normal"
        />
      </label>
      <p id={id} className="mt-1 text-xs text-tinta-2">
        Paling banyak {formatRupiah(form.max)}, sebesar yang dibayar pelanggan.
      </p>
    </>
  );
}
