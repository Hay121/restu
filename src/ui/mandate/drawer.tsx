import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

type Props = { title: string; note: string; isOpen?: boolean; children: ReactNode };

// Bagian yang jarang diubah, tersimpan di lacinya. Judul dan keadaannya tetap terbaca, isinya dibuka dengan menekannya.
export const Drawer = ({ title, note, isOpen = false, children }: Props) => (
  <details open={isOpen} className="group/laci">
    <summary className="grid min-h-15 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 bg-kertas px-5 py-2.5 shadow-kertas -outline-offset-3 hover:bg-air @3xl:px-7 [&::-webkit-details-marker]:hidden">
      <span className="@2xl:flex @2xl:items-baseline @2xl:justify-between @2xl:gap-x-6">
        <h2 className="text-lg leading-snug font-extrabold">{title}</h2>{" "}
        <span className="block text-sm text-tinta-2">{note}</span>
      </span>
      <ChevronDown size={20} strokeWidth={2.2} aria-hidden className="group-open/laci:rotate-180 motion-safe:transition-transform" />
    </summary>
    <div className="pt-4 pb-7">{children}</div>
  </details>
);
