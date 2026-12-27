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

// Mistarnya tergeletak melintang di atas notanya, jadi sedikit lebih lebar daripada kertasnya. Saat difokus, pilihan cepat
// di bawahnya ikut tampak di atas tombol yang menempel. Jumlah kedua scroll-m-nya harus muat di panel ponsel; kalau tidak,
// halaman di luarnya ikut tergulung.
function Percent({ form: { autoMax = 0, max }, value, onChange }: Props<DiscountForm>) {
  const zones: Zone[] = [
    ...(autoMax > 0 ? [{ control: "auto" as const, from: 0, upTo: Math.min(autoMax, max) }] : []),
    ...(autoMax < max ? [{ control: "ask" as const, from: autoMax, upTo: max }] : []),
  ];
  return (
    <div className="mt-5 mb-1 motion-safe:animate-taruh">
      <Ruler
        zones={zones}
        max={max}
        step={1}
        scale={(percent) => `${percent}%`}
        upper={{ label: "Diskon", value, text: `${value}%`, spokenText: `${value} persen`, min: 1, isFocused: true, onChange }}
        className="-mx-7 @max-3xs:-mx-4 [&_input]:scroll-mt-52 [&_input]:scroll-mb-60"
      />
      <div role="group" aria-label="Pilihan cepat" className="mt-3.5 grid grid-flow-col gap-2 empty:hidden">
        {quickPercents(max).map((percent) => (
          <button
            key={percent}
            type="button"
            aria-pressed={percent === value}
            onClick={() => onChange(percent)}
            className="min-h-11 cursor-pointer rounded-m border-[1.5px] border-garis-kuat bg-kertas text-sm font-bold tabular-nums hover:bg-air aria-pressed:border-tinta aria-pressed:bg-tinta aria-pressed:text-kertas"
          >
            {percent}%
          </button>
        ))}
      </div>
    </div>
  );
}

const QUICK_SHOWN = 4;

// Empat angka bulat terbesar yang masih di dalam batasnya, supaya jarinya tidak perlu tepat di mistarnya.
export function quickPercents(max: number): number[] {
  const step = max > 30 ? 10 : 5;
  const all = Array.from({ length: Math.floor(max / step) }, (_, index) => (index + 1) * step);
  return all.slice(-QUICK_SHOWN);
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
