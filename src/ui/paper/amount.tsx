const LETTER_WIDTH = 0.54; // Lebar rata-rata satu huruf, dalam em.

// text: rupiah yang sudah diformat. share: bagian lebar wadah (@container) yang boleh dipakai. max: ukuran terbesarnya, dalam rem.
type Props = { text: string; share?: number; max?: number; className?: string };

// Jumlah uang yang sedang dibicarakan sebuah layar, sebesar mungkin tanpa meluber. "Rp"-nya lebih kecil, supaya angkanya yang
// terbaca dulu.
export function Amount({ text, share = 0.7, max = 3.625, className = "" }: Props) {
  const [, sign, digits] = /^(-?)Rp(.+)$/.exec(text) ?? [];
  const widest = (share * 100) / (LETTER_WIDTH * text.length);
  return (
    <span style={{ fontSize: `min(${max}rem, ${widest.toFixed(1)}cqi)` }} className={`leading-none font-extrabold tracking-[-0.05em] whitespace-nowrap ${className}`}>
      {sign}
      {digits && <small className="mr-[0.06em] text-[0.56em] tracking-[-0.03em]">Rp</small>}
      {digits ?? text}
    </span>
  );
}

// Angka lama, dicoret pena.
export const Struck = ({ children }: { children: React.ReactNode }) => (
  <s className="relative whitespace-nowrap text-tinta-2 tabular-nums no-underline after:absolute after:inset-x-[-3px] after:top-1/2 after:h-0.5 after:-rotate-4 after:rounded-full after:bg-tinta">
    {children}
  </s>
);
