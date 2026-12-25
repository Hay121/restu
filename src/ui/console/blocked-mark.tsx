import { Ban } from "lucide-react";

// Memblokir adalah keputusan pemilik, jadi warnanya sama dengan yang dipegang pemilik.
export const BlockedMark = () => (
  <span className="inline-flex items-center gap-1 text-sm font-semibold text-manual">
    <Ban size={16} strokeWidth={1.75} className="shrink-0" aria-hidden /> Diblokir
  </span>
);
