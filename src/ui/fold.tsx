import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

// Isi yang jarang dibutuhkan, dibuka dengan menekan judulnya.
export const Fold = ({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) => (
  <details className={`group/lipatan ${className}`}>
    <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 font-bold [&::-webkit-details-marker]:hidden">
      <ChevronRight size={18} strokeWidth={2.4} aria-hidden className="shrink-0 group-open/lipatan:rotate-90 motion-safe:transition-transform" />
      {title}
    </summary>
    {children}
  </details>
);
