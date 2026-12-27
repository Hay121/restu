import { Lock } from "lucide-react";

const RULES = [
  ["Mengarang harga, ongkir, atau total", "Semuanya dihitung server dari katalog dan tarif kurir."],
  ["Memesan kurir sebelum lunas", "Kurir hanya dipesan untuk pesanan yang pembayarannya sudah dipastikan."],
  ["Refund melebihi pembayaran", "Refund tidak pernah melebihi yang sudah dibayar dan belum dikembalikan."],
  ["Menganggap lunas dari foto bukti transfer", "Yang menentukan lunas penyedia pembayaran, atau kamu lewat Kartu Restu."],
  ["Membuka data pelanggan lain", "Restu hanya melihat data pelanggan yang sedang ia layani."],
  ["Mengubah halaman ini atau menyetujui permintaannya sendiri", "Keduanya hanya bisa dilakukan lewat tombolmu."],
];

// Invarian (PRD §5.5): ditegakkan kode dan tidak punya tombol, termasuk untuk pemilik. Karena itu kertasnya di bawah
// lembar kaca yang disekrup ke meja: terbaca, tetapi tidak bisa disentuh.
export function LockedRules() {
  return (
    <section aria-labelledby="terkunci" className="lembar-kaca relative isolate rounded-m px-9 py-9 @3xl:px-14 @3xl:py-11">
      <span aria-hidden className="absolute inset-4 -z-10 -rotate-[0.35deg] bg-[#d6ebe6] shadow-kertas @3xl:inset-5" />
      <div className="flex flex-wrap items-start gap-4">
        <div className="grow basis-40">
          <h2 id="terkunci" className="text-xl font-extrabold">
            Selalu dilarang
          </h2>
          <p>Aturan ini terkunci untuk siapa pun, termasuk kamu.</p>
        </div>
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-tinta text-kertas">
          <Lock size={24} strokeWidth={2} />
        </span>
      </div>
      <ul className="mt-4 grid gap-x-10 gap-y-4 @3xl:grid-cols-2">
        {RULES.map(([title, text]) => (
          <li key={title}>
            <p className="font-bold">{title}</p>
            <p className="text-sm text-tinta-2">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
