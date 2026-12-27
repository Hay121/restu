import type { ReactNode } from "react";

// Baris nota kontan: banyaknya, namanya, lalu jumlahnya, dengan garis cetakan di antaranya.
export const Ledger = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <dl className={`border-t-[1.5px] border-garis text-sm leading-snug ${className}`}>{children}</dl>
);

// hasQty: di nota yang barisnya berupa barang, kolom banyaknya tetap ada walau barisnya ongkir atau diskon.
type LineProps = { qty?: number; hasQty?: boolean; label: ReactNode; detail?: ReactNode; children?: ReactNode };

export const LedgerLine = ({ qty, hasQty = qty !== undefined, label, detail, children }: LineProps) => (
  <div className="flex border-b-[1.5px] border-garis">
    <dt className="flex min-w-0 grow">
      {hasQty && <span className="w-8 shrink-0 border-r-[1.5px] border-garis py-1.5 pl-0.5 font-bold tabular-nums">{qty}</span>}
      <span className={`min-w-0 py-1.5 wrap-anywhere ${hasQty ? "pl-2.5" : ""}`}>
        {label}
        {detail && <span className="block text-tinta-2">{detail}</span>}
      </span>
    </dt>
    {children !== undefined && <dd className="shrink-0 py-1.5 pl-3 text-right font-semibold tabular-nums">{children}</dd>}
  </div>
);
