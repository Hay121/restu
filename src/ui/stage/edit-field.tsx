"use client";

import { useId } from "react";
import type { ApprovalForm, DiscountForm } from "@/db/schema";
import { formatRupiah } from "@/lib/money";
import { Ruler, type Zone } from "@/ui/ruler";

export type NumberForm = Extract<ApprovalForm, { value: number }>;
type Props<Form = NumberForm> = { form: Form; value: number; onChange: (value: number) => void };

export const isWithinLimit = ({ max }: NumberForm, value: number) => value >= 1 && value <= max;

// Isian yang boleh diubah pemilik sebelum menyetujui. Batasnya diperiksa lagi di server.
export const EditField = ({ form, ...props }: Props) => (form.field === "percent" ? <Percent form={form} {...props} /> : <Amount form={form} {...props} />);

// Mistarnya tergeletak melintang di atas notanya, jadi sedikit lebih lebar daripada kertasnya.
function Percent({ form: { autoMax = 0, max }, value, onChange }: Props<DiscountForm>) {
  const zones: Zone[] = [
    ...(autoMax > 0 ? [{ control: "auto" as const, from: 0, upTo: Math.min(autoMax, max) }] : []),
    ...(autoMax < max ? [{ control: "ask" as const, from: autoMax, upTo: max }] : []),
  ];
  return (
    <Ruler
      zones={zones}
      max={max}
      step={1}
      scale={(percent) => `${percent}%`}
      upper={{ label: "Diskon", value, text: `${value}%`, spokenText: `${value} persen`, min: 1, isFocused: true, onChange }}
      className="-mx-7 mt-5 mb-3 motion-safe:animate-taruh @max-3xs:-mx-4"
    />
  );
}

// Yang diketik hanya angkanya; titik ribuannya terbaca di label dan di tombol, supaya kursornya tidak melompat.
// scroll-mb: tombol yang menempel di dasar kartu tidak boleh menutupi isiannya.
function Amount({ form, value, onChange }: Props) {
  const id = useId();
  return (
    <>
      <label className="mt-4 block text-sm font-bold">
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
          className="isian mt-1.5 block min-h-13 w-full scroll-mb-52 text-xl font-bold tabular-nums"
        />
      </label>
      <p id={id} className="mt-1 text-sm text-tinta-2">
        Paling banyak {formatRupiah(form.max)}.
      </p>
    </>
  );
}
