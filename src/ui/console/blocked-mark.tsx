import { Ban } from "lucide-react";

// Memblokir adalah keputusan pemilik, jadi warnanya sama dengan yang dipegang pemilik. Langsung di atas meja: isOnDesk.
export const BlockedMark = ({ isOnDesk = false }: { isOnDesk?: boolean }) => (
  <span className={`inline-flex items-center gap-1.5 text-sm font-bold text-manual ${isOnDesk ? "min-h-7 rounded-s bg-kertas px-2.5 py-0.5" : ""}`}>
    <Ban size={17} strokeWidth={2} className="shrink-0" aria-hidden /> Diblokir
  </span>
);
