import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { ConsoleLink } from "./link";

// Daftar di atas selembar kertas, untuk hal-hal yang masing-masing punya halaman rinciannya.
export const Rows = ({ label, className = "", children }: { label?: string; className?: string; children: ReactNode }) => (
  <ul aria-label={label} className={`bg-kertas shadow-kertas ${className}`}>
    {children}
  </ul>
);

type RowProps = {
  href: string;
  lead?: ReactNode; // Wajah, gambar barang, atau ikon.
  title: ReactNode;
  detail?: ReactNode;
  trail?: ReactNode; // Jumlah uang, waktu, atau statusnya.
};

// Seluruh barisnya bisa disentuh, tetapi yang dibacakan sebagai tautan hanya judulnya.
export const Row = ({ href, lead, title, detail, trail }: RowProps) => (
  <li className="group relative flex min-h-16 items-center gap-3.5 px-4 py-3 transition-colors not-first:border-t-[1.5px] not-first:border-garis hover:bg-air sm:px-5">
    {lead}
    <div className="flex min-w-0 grow flex-wrap items-center gap-x-4 gap-y-1">
      <div className="min-w-0 grow basis-48">
        <ConsoleLink href={href} className="font-bold outline-none after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3">
          {title}
        </ConsoleLink>
        {detail && <div className="text-sm text-tinta-2">{detail}</div>}
      </div>
      {trail}
    </div>
    <ChevronRight size={20} strokeWidth={2} aria-hidden className="shrink-0 text-garis-kuat motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
  </li>
);
