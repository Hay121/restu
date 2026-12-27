// Bagian yang sudah tercapai dari sebuah batas, dari 0 sampai 1. Hiasan saja: angkanya selalu ditulis di dekatnya.
export const Meter = ({ part, className = "bg-tinta" }: { part: number; className?: string }) => (
  <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-tinta/12">
    <span style={{ width: `${Math.max(0, Math.min(1, part)) * 100}%` }} className={`block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-out ${className}`} />
  </span>
);
