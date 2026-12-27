import type { ReactNode } from "react";

// Baris nota kontan: banyaknya, namanya, lalu jumlahnya, dengan garis cetakan di antaranya.
export const Ledger = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <dl className={`border-t-[1.5px] border-garis text-sm leading-snug ${className}`}>{children}</dl>
);

// hasQty: di nota yang barisnya berupa barang, kolom banyaknya tetap ada walau barisnya ongkir atau diskon.
type LineProps = { qty?: number; hasQty?: boolean; label: ReactNode; detail?: ReactNode; children?: ReactNode };

// Label pendek hanya menuntut tempat selebar hurufnya, jadi jumlahnya tidak turun baris selagi masih muat di sebelahnya.
const roomFor = (label: string, hasQty: boolean) => ({ flexBasis: `min(8.5rem, ${label.length + (hasQty ? 5 : 0)}ch)` });

// Baris yang bergambar lebih tinggi dari hurufnya, jadi angkanya ikut ditengahkan. Bila tempatnya kurang, jumlahnya turun ke
// bawah namanya.
export const LedgerLine = ({ qty, hasQty = qty !== undefined, label, detail, children }: LineProps) => (
  <div className={`group/baris flex flex-wrap border-b-[1.5px] border-garis has-[svg]:items-center ${hasQty ? "" : "py-1.5"}`}>
    <dt style={typeof label === "string" && !detail ? roomFor(label, hasQty) : undefined} className="flex min-w-0 grow basis-34">
      {hasQty && <span className="w-8 shrink-0 border-r-[1.5px] border-garis py-1.5 pl-0.5 font-bold tabular-nums group-has-[svg]/baris:grid group-has-[svg]/baris:content-center">{qty}</span>}
      <span className={`min-w-0 wrap-anywhere ${hasQty ? "py-1.5 pl-2.5" : ""}`}>
        {label}
        {detail && <span className="block text-tinta-2">{detail}</span>}
      </span>
    </dt>
    {children !== undefined && <dd className={`ml-auto shrink-0 pl-3 text-right font-semibold tabular-nums ${hasQty ? "py-1.5" : ""}`}>{children}</dd>}
  </div>
);
