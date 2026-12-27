import type { ReactNode } from "react";

// Selembar nota: tepi bawahnya bergerigi seperti kertas kasir. Geriginya memotong apa pun yang melekat pada kertasnya,
// jadi bayangannya ditaruh di pembungkusnya.
export const Note = ({ className = "", children }: { className?: string; children: ReactNode }) => (
  <div className={`bayang-kertas ${className}`}>
    <div className="@container tepi-nota bg-kertas px-5 pt-5 pb-8 @max-3xs:px-3">{children}</div>
  </div>
);

type LineProps = { label: string; detail?: ReactNode; isMain?: boolean; children: ReactNode };

// Satu baris nota: namanya di kiri, isinya di kanan. Isinya turun ke baris berikut bila tidak muat.
export const NoteLine = ({ label, detail, isMain = false, children }: LineProps) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
    <dt className={`min-w-0 ${isMain ? "font-extrabold" : "font-semibold"}`}>{label}</dt>
    <dd className="ml-auto text-right font-bold tabular-nums">{children}</dd>
    {detail && <dd className="basis-full text-sm text-tinta-2">{detail}</dd>}
  </div>
);
