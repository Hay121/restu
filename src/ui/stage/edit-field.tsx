"use client";

import { useId, useLayoutEffect, useRef } from "react";
import type { ApprovalForm, DiscountForm } from "@/db/schema";
import { formatRupiah } from "@/lib/money";
import { Ruler, type Zone } from "@/ui/ruler";
import { keepWhole } from "./scroller";

export type NumberForm = Extract<ApprovalForm, { value: number }>;
type Props<Form = NumberForm> = { form: Form; value: number; onChange: (value: number) => void; onCancel: () => void };

export const isWithinLimit = ({ max }: NumberForm, value: number) => value >= 1 && value <= max;

// Isian yang boleh diubah pemilik sebelum menyetujui. Batasnya diperiksa lagi di server.
export function EditField({ form, ...props }: Props) {
  const field = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    keepWhole(field.current);
  }, []);
  return (
    <div ref={field} className="mb-3 motion-safe:animate-taruh">
      {form.field === "percent" ? <Percent form={form} {...props} /> : <Amount form={form} {...props} />}
    </div>
  );
}

// Mistarnya tergeletak melintang di atas notanya, jadi sedikit lebih lebar daripada kertasnya. Saat difokus, total di atasnya
// dan tombol setuju di bawahnya ikut tampak. Jumlah kedua scroll-m-nya harus muat di panel ponsel; kalau tidak, halaman di
// luarnya ikut tergulung.
function Percent({ form: { autoMax = 0, max }, value, onChange, onCancel }: Props<DiscountForm>) {
  const zones: Zone[] = [
    ...(autoMax > 0 ? [{ control: "auto" as const, from: 0, upTo: Math.min(autoMax, max) }] : []),
    ...(autoMax < max ? [{ control: "ask" as const, from: autoMax, upTo: max }] : []),
  ];
  return (
    <>
      <Ruler
        zones={zones}
        max={max}
        step={1}
        scale={(percent) => `${percent}%`}
        upper={{ label: "Diskon", value, text: `${value}%`, spokenText: `${value} persen`, min: 1, isFocused: true, onChange }}
        className="-mx-7 @max-3xs:-mx-4 [&_input]:scroll-mt-18 [&_input]:scroll-mb-36"
      />
      <div className="mt-3.5 flex flex-wrap gap-2">
        <div role="group" aria-label="Pilihan cepat" className="grid grow basis-50 grid-flow-col auto-cols-[minmax(0,1fr)] gap-2 empty:hidden">
          {quickPercents(max).map((percent) => (
            <button
              key={percent}
              type="button"
              aria-pressed={percent === value}
              onClick={() => onChange(percent)}
              className="min-h-11 cursor-pointer rounded-m border-[1.5px] border-garis-kuat bg-kertas px-0 text-sm whitespace-nowrap font-bold tabular-nums hover:bg-air aria-pressed:border-tinta aria-pressed:bg-tinta aria-pressed:text-kertas"
            >
              {percent}%
            </button>
          ))}
        </div>
        <Cancel onCancel={onCancel} />
      </div>
    </>
  );
}

const Cancel = ({ onCancel }: Pick<Props, "onCancel">) => (
  <button type="button" onClick={onCancel} className="ml-auto min-h-11 shrink-0 cursor-pointer px-1.5 text-sm font-bold underline decoration-[1.5px] underline-offset-4">
    Batal<span className="sr-only"> ubah</span>
  </button>
);

const QUICK_SHOWN = 4;

// Empat angka bulat terbesar yang masih di dalam batasnya, supaya jarinya tidak perlu tepat di mistarnya.
export function quickPercents(max: number): number[] {
  const step = max > 30 ? 10 : 5;
  const all = Array.from({ length: Math.floor(max / step) }, (_, index) => (index + 1) * step);
  return all.slice(-QUICK_SHOWN);
}

// Yang diketik hanya angkanya; titik ribuannya terbaca di totalnya dan di tombol, supaya kursornya tidak melompat.
// scroll-mb: tombol setujunya ikut tampak saat isiannya difokus.
function Amount({ form, value, onChange, onCancel }: Props) {
  const id = useId();
  return (
    <>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <label htmlFor={id} className="font-bold">
          Jumlah yang dikembalikan
        </label>
        <span id={`${id}-batas`} className="text-tinta-2">
          Paling banyak {formatRupiah(form.max)}
        </span>
      </p>
      <div className="mt-1.5 flex gap-2">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={12}
          value={value || ""}
          aria-invalid={!isWithinLimit(form, value)}
          aria-describedby={`${id}-batas`}
          onChange={(event) => onChange(Number(event.target.value.replaceAll(/\D/g, "")))}
          className="isian min-h-13 w-full min-w-0 scroll-mt-24 scroll-mb-24 text-xl font-bold tabular-nums"
        />
        <Cancel onCancel={onCancel} />
      </div>
    </>
  );
}
