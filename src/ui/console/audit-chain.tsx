import { Check, Search, Unlink2 } from "lucide-react";

// Lamanya kaca pembesar menyusuri rantai. Mata rantai di daftar catatannya menebal dalam waktu yang sama.
export const SWEEP_MS = 1_200;

type Props = { part: number; outcome: "idle" | "checking" | "whole" | "broken" };

// Rantai catatan dari yang pertama di kiri sampai yang terbaru di kanan. Kaca pembesarnya menyusuri rantai itu, dan berhenti
// di mata rantai yang rusak bila ada. part: bagian yang sudah terbukti menyambung, dari 0 sampai 1. Hiasan saja, karena
// hasilnya selalu ditulis di bawahnya. Ukurannya dalam px, supaya tetap cocok dengan polanya saat hurufnya dibesarkan.
export function AuditChain({ part, outcome }: Props) {
  const Icon = { idle: Search, checking: Search, whole: Check, broken: Unlink2 }[outcome];
  const isBroken = outcome === "broken";
  return (
    <div aria-hidden className="relative h-[80px] overflow-hidden">
      <Links tone="pucat" className="text-garis" />
      <div style={{ clipPath: `inset(0 ${(1 - part) * 100}% 0 0)`, transitionDuration: `${SWEEP_MS}ms` }} className="absolute inset-0 ease-linear motion-safe:transition-[clip-path]">
        <Links tone="tinta" className="text-tinta" />
      </div>
      <div style={{ left: `calc(20px + (100% - 100px) * ${part})`, transitionDuration: `${SWEEP_MS}ms` }} className="absolute top-[8px] ease-linear motion-safe:transition-[left]">
        <span className="absolute top-[43px] left-[39px] h-[28px] w-[10px] origin-top -rotate-45 rounded-full bg-[#b8743c]" />
        <span
          className={`relative grid size-[52px] place-items-center rounded-full border-[5px] bg-kertas shadow-kertas ${isBroken ? "border-tolak text-tolak" : "border-tinta"}`}
        >
          <Icon size={22} strokeWidth={2.6} />
        </span>
      </div>
    </div>
  );
}

// Satu mata rantai rebah, lalu satu yang tegak, berulang selebar tempatnya.
const Links = ({ tone, className }: { tone: string; className: string }) => (
  <svg width="100%" height="100%" className={`absolute inset-0 ${className}`}>
    <pattern id={`rantai-${tone}`} width="52" height="80" patternUnits="userSpaceOnUse">
      <g fill="none" stroke="currentColor" strokeWidth="5">
        <rect x="6.5" y="24" width="39" height="22" rx="11" />
        <path d="M0 35h11M41 35h11" strokeWidth="7" strokeLinecap="round" />
      </g>
    </pattern>
    <rect width="100%" height="100%" fill={`url(#rantai-${tone})`} />
  </svg>
);
