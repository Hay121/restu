import { ShieldX, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/ui/avatar";

const PICKETS = 9;

// Palang berisi aturan yang menahan, dipaku melintang sedikit melewati kedua tepi kertasnya.
export const Rail = ({ icon: Icon = ShieldX, className = "-mx-10 px-7", children }: { icon?: LucideIcon; className?: string; children: ReactNode }) => (
  <span className={`palang-pagar relative z-10 flex items-start gap-2.5 py-2.5 leading-snug shadow-kertas ${className}`}>
    <Icon size={18} strokeWidth={2.2} className="mt-px shrink-0" aria-hidden />
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </span>
);

// Permintaan yang dilarang: yang memintanya menengok dari balik pagar, lalu aturannya jatuh sebagai palang yang menahannya di
// sana. Sekeluarga dengan pagar di Uji Batas. Kepalanya di sela baris judul di atasnya, supaya hemat tempat di ponsel.
export const Barrier = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="relative isolate -mt-3 pt-16 pb-4">
    <span aria-hidden className="absolute top-0 left-[63%] -z-20 -translate-x-1/2">
      <span className="block [animation-iteration-count:2] motion-safe:animate-lompat">
        <Avatar name={name} size="l" />
      </span>
    </span>
    <span aria-hidden className="bayang-kertas absolute inset-x-0 top-9 bottom-0 -z-10 flex gap-[1.5%]">
      {Array.from({ length: PICKETS }, (_, index) => (
        <span key={index} className="bilah-pagar grow" />
      ))}
    </span>
    <Rail className="-mx-6 px-7 [animation-delay:450ms] motion-safe:animate-taruh">{children}</Rail>
  </div>
);
