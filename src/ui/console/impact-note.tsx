import { ChevronDown } from "lucide-react";
import type { Impact } from "@/agent/console/impact";
import { formatRoughly } from "@/lib/time";
import { ImpactTable, MINUTE_MS } from "./impact-table";

// Dasbor Dampak (PRD §7.5 S2): yang dikerjakan Restu untukmu seminggu ini, lalu hitungannya. Perkiraan waktunya tidak pernah
// tampil tanpa anggapan menitnya (PRD §12.1).
export function ImpactNote({ impact }: { impact: Impact }) {
  const { orders, steps, savedMinutes, decided, held } = impact;
  const done = steps.filter(({ week }) => week > 0);
  if (orders.week.total + done.length + decided.week + held.week === 0) {
    return <p className="mt-1">Belum ada yang bisa dihitung. Angkanya muncul setelah Restu melayani pelanggan di toko ini.</p>;
  }
  return (
    <div className="@container mt-3 bg-kertas px-5 pt-4 pb-1.5 shadow-kertas">
      <p className="text-sm text-tinta-2">7 hari terakhir</p>
      <ul className="mt-1.5 grid grid-cols-1 gap-x-8 gap-y-2 @xl:grid-cols-2">
        {savedMinutes.week > 0 && <Fact figure={formatRoughly(savedMinutes.week * MINUTE_MS)} text="perkiraan waktumu yang dihemat" />}
        {orders.week.total > 0 && <Fact figure={`${orders.week.alone} dari ${orders.week.total}`} text="pesanan selesai tanpa kamu" />}
        {decided.week > 0 && <Fact figure={String(decided.week)} text="keputusan yang kamu ambil" />}
        {held.week > 0 && <Fact figure={String(held.week)} text="permintaan ditahan aturanmu" />}
      </ul>
      {savedMinutes.week > 0 && <p className="mt-2.5 text-sm text-tinta-2">Waktunya perkiraan, belum diukur.</p>}
      <details className="group mt-1.5 text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden">
          Lihat hitungannya
          <ChevronDown size={18} strokeWidth={2.2} aria-hidden className="group-open:rotate-180 motion-safe:transition-transform" />
        </summary>
        <ImpactTable impact={impact} done={done} />
      </details>
    </div>
  );
}

const Fact = ({ figure, text }: { figure: string; text: string }) => (
  <li className="grid grid-cols-[5.75rem_minmax(0,1fr)] items-baseline gap-x-3">
    <strong className="text-xl leading-tight font-extrabold tracking-[-0.03em]">{figure}</strong> <span className="leading-snug">{text}</span>
  </li>
);
