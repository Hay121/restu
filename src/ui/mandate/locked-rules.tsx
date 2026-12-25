import { Lock } from "lucide-react";

const RULES = [
  ["Mengarang harga, ongkir, atau total", "Semuanya dihitung server dari katalog dan tarif kurir."],
  ["Memesan kurir sebelum lunas", "Kurir hanya dipesan untuk pesanan yang pembayarannya sudah dipastikan."],
  ["Refund melebihi pembayaran", "Refund tidak pernah melebihi yang sudah dibayar dan belum dikembalikan."],
  ["Menganggap lunas dari foto bukti transfer", "Yang menentukan lunas penyedia pembayaran, atau kamu lewat Kartu Restu."],
  ["Membuka data pelanggan lain", "Restu hanya melihat data pelanggan yang sedang ia layani."],
  ["Mengubah halaman ini atau menyetujui permintaannya sendiri", "Keduanya hanya bisa dilakukan lewat tombolmu."],
];

// Invarian (PRD §5.5): ditegakkan kode dan tidak punya tombol, termasuk untuk pemilik.
export function LockedRules() {
  return (
    <section aria-labelledby="terkunci">
      <h2 id="terkunci" className="text-xl font-bold">
        Selalu dilarang
      </h2>
      <p className="mt-1 text-tinta-2">Aturan ini terkunci untuk siapa pun, termasuk kamu.</p>
      <ul className="mt-4">
        {RULES.map(([title, text]) => (
          <li key={title} className="flex gap-3 border-t border-garis py-3">
            <Lock size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-tolak" />
            <div>
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-tinta-2">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
