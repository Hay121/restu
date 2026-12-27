import type { ReactNode } from "react";
import { ControlMark, type Control } from "@/ui/control";

// Kertas sambung dari mesin cetak: catatan yang ditulis sistemnya sendiri. Dipakai Jejak, Aktivitas, dan Audit.
export const Printout = ({ className = "", children }: { className?: string; children: ReactNode }) => (
  <div className={`kertas-sambung pt-3 pb-4 shadow-kertas ${className}`}>{children}</div>
);

// Baris berturut-turut di bawah kendali yang sama, jadi kendalinya cukup disebut sekali. "Perlu restu" diberi warna penuh,
// karena hanya itu yang menunggu manusia.
export const PrintGroup = ({ control, label, children }: { control: Control; label?: string; children: ReactNode }) => (
  <li className="mt-2 first:mt-0">
    <ControlMark control={control} label={label} isFilled={control === "ask"} className="my-1.5" />
    <ol>{children}</ol>
  </li>
);

type LineProps = {
  title: ReactNode;
  detail?: ReactNode;
  isCurrent?: boolean; // Sedang dikerjakan atau sedang ditunggu.
  isFresh?: boolean; // Baru saja masuk, jadi terlihat seperti baru dicetak.
  children?: ReactNode;
};

// Belangnya melebar sampai garis lubang di kedua sisi, seperti kertas komputer.
export const PrintLine = ({ title, detail, isCurrent = false, isFresh = false, children }: LineProps) => (
  <li
    className={`-mx-2 px-2 py-2 text-sm wrap-anywhere ${isCurrent ? "border-l-4 border-tunggu-isi bg-kertas pl-2" : "odd:bg-arsip-tua"} ${isFresh ? "motion-safe:animate-cetak" : ""}`}
  >
    <div className="leading-snug font-bold">{title}</div>
    {detail && <div className="mt-0.5 text-arsip-teks">{detail}</div>}
    {children}
  </li>
);
