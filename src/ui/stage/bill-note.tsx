import { formatRupiah } from "@/lib/money";
import { keepUnits } from "@/ui/unbroken";
import type { Bill } from "./bill";

// Salinan merah muda dari notanya: lembar yang memang untuk pelanggan. Selebar gelembung pesannya.
export const BillNote = ({ lines, totalIdr }: Pick<Bill, "lines" | "totalIdr">) => (
  <dl className="tepi-nota -mx-3 my-2 bg-salinan px-3 pt-2.5 pb-4 text-sm leading-snug">
    {lines.map(({ label, amountIdr }, index) => (
      <div key={index} className="flex justify-between gap-3 py-1">
        <dt className="min-w-0 wrap-anywhere">{keepUnits(label)}</dt>
        <dd className="shrink-0 font-semibold tabular-nums">{formatRupiah(amountIdr)}</dd>
      </div>
    ))}
    <div className="mt-1.5 flex items-baseline justify-between gap-3 border-t-[1.5px] border-tinta/35 pt-1.5">
      <dt className="text-base font-bold">Total</dt>
      <dd className="text-xl font-extrabold tracking-[-0.04em] tabular-nums">{formatRupiah(totalIdr)}</dd>
    </div>
  </dl>
);
