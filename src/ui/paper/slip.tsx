import type { ReactNode } from "react";

// Dua salinan karbon yang menyembul di balik lembar putihnya: merah muda untuk pelanggan, kuning untuk arsip. Pembungkusnya
// perlu kelas "relative isolate", dan jarak 10 px di kanan dan bawah.
export const CarbonCopies = () => (
  <>
    <span aria-hidden className="absolute inset-0 -z-20 translate-x-[9px] translate-y-[10px] rotate-[0.3deg] bg-arsip-tua shadow-kertas" />
    <span aria-hidden className="absolute inset-0 -z-10 translate-x-[4px] translate-y-[5px] rotate-[0.12deg] bg-salinan shadow-kertas" />
  </>
);

// Sobekan di atas sebuah nota: siapa yang ditunggu, dan sampai kapan. Deretan lubangnya menembus ke salinan di belakangnya.
// Topengnya hanya di dua garis tipis, supaya isi notanya tidak ikut digambar ulang lewat topeng.
export const TearStrip = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className="block">
    <span className={`flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-5 pt-2 text-sm font-semibold @max-3xs:px-3 ${className}`}>{children}</span>
    <span aria-hidden className={`lubang-bawah block h-2.5 ${className}`} />
    <span aria-hidden className="lubang-atas block h-2.5 bg-kertas" />
  </span>
);
