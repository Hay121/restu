import type { ReactNode } from "react";

// Yang tampil di Meja pemilik sebelum apa pun terjadi: siapa yang dimainkan pengunjung, dan apa isi ketiga panelnya. Gambarnya
// meniru panelnya sendiri, supaya bisa dicocokkan tanpa membaca.
export const HowToPlay = () => (
  <div className="py-3">
    <p className="text-xl leading-snug font-extrabold text-balance">Kamu jadi pelanggan sekaligus pemiliknya.</p>
    <ol className="mt-3.5 grid grid-cols-1 gap-y-3.5">
      {PANELS.map(({ name, text, art }, index) => (
        <li key={name} className="flex items-center gap-4.5">
          <span className="relative shrink-0">
            <svg viewBox="0 0 64 64" className="size-17 lg:[@media(max-height:46rem)]:size-15" aria-hidden>
              {art}
            </svg>
            <span aria-hidden className="absolute -top-1 -left-1.5 grid size-6.5 place-items-center rounded-full bg-tinta text-sm font-extrabold text-kertas ring-2 ring-meja">
              {index + 1}
            </span>
          </span>
          <p className="max-w-88 leading-snug text-pretty">
            <strong className="block font-extrabold">{name}</strong> {text}
          </p>
        </li>
      ))}
    </ol>
  </div>
);

const PANELS: { name: string; text: string; art: ReactNode }[] = [
  {
    name: "Pelanggan",
    text: "Kirim contoh pesannya, atau tulis sendiri.",
    art: (
      <>
        <rect x="16" y="4" width="32" height="56" rx="7" fill="#0c2a26" />
        <rect x="19.500" y="9" width="25" height="46" rx="3.500" fill="#eaf5f2" />
        <path d="M27 15h14.500v13H27a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z" fill="#0c2a26" />
        <path d="M28 20h9M28 24h6" stroke="#bcd8d2" strokeWidth="2" strokeLinecap="round" />
        <path d="M22.500 33H36a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H22.500z" fill="#fff" />
        <path d="M26 38h9M26 41.500h5" stroke="#9db5af" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Jejak",
    text: "Restu langsung bekerja. Langkahnya tercetak di sana.",
    art: (
      <>
        <path d="M11 5h42v54H11z" fill="#fbf0bd" />
        <path d="M18 14h28v9H18zM18 32h28v9H18z" fill="#f6e6a0" />
        <path d="M18 5v54M46 5v54" stroke="#d2bd64" strokeWidth="1" strokeDasharray="2 2" />
        {[10, 19, 28, 37, 46, 55].map((y) => (
          <g key={y} fill="#63baab">
            <circle cx="14.500" cy={y} r="1.800" />
            <circle cx="49.500" cy={y} r="1.800" />
          </g>
        ))}
        <path d="M21.500 18.500h17M21.500 27.500h20M21.500 36.500h14" stroke="#4a5540" strokeWidth="2.200" strokeLinecap="round" />
        <path d="M18 45.500h3v9h-3z" fill="#f2a20c" />
        <path d="M24.500 50h15" stroke="#4a5540" strokeWidth="2.200" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Meja pemilik",
    text: "Yang melewati batasmu berhenti di sini, dan kamu yang memutuskan.",
    art: (
      <>
        <path d="M12 9h44v50H12z" fill="#fbf0bd" />
        <path d="M10 7h44v50H10z" fill="#f7c6ce" />
        <path d="M8 5h44v50H8z" fill="#fff" />
        <path d="M8 5h44v11H8z" fill="#f2a20c" />
        <path d="M26 10.500h15" stroke="#0c2a26" strokeWidth="2.600" strokeLinecap="round" />
        <path d="M13 23h17M13 29.500h23" stroke="#9db5af" strokeWidth="2.200" strokeLinecap="round" />
        <path d="M13 41h19a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z" fill="#0b7a5b" />
        <path d="M38 42h9v7h-9z" fill="#fff" stroke="#6f8f88" strokeWidth="1.600" strokeLinejoin="round" />
      </>
    ),
  },
];
