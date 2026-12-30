import { Restu } from "@/ui/art/restu";

// Yang dikerjakan tangan untuk satu pesanan lewat chat (PRD §3.3), berurutan.
export const CHORES = [
  "Baca chatnya",
  "Cek stok",
  "Tanya alamat",
  "Cek ongkir",
  "Hitung total",
  "Kirim tagihan",
  "Cek uang masuk",
  "Cocokkan bukti",
  "Catat pesanan",
  "Pesan kurir",
  "Kirim resi",
  "Kurangi stok",
];
const SOURCE = "https://www.bps.go.id/id/publication/2025/11/28/647323224ecc656c2933571b/statistik-e-commerce-2024.html";

// Kenapa Restu dibuat: daftar kerja satu pesanan, yang dicoretnya satu per satu selagi pengunjung menggulung ke sini.
export const Chores = () => (
  <section aria-labelledby="kenapa" className="mt-16 grid gap-x-16 gap-y-26 lg:mt-36 lg:grid-cols-[5fr_6fr] lg:items-center">
    <div>
      <h2 id="kenapa" className="text-2xl font-extrabold tracking-[-0.03em] lg:text-[2.75rem]/[1.08]">
        <span className="block">Satu pesanan,</span> dua belas pekerjaan.
      </h2>
      <p className="mt-3 max-w-120 md:text-lg">
        Hampir semua toko online di Indonesia berjualan lewat chat. Sesudah pelanggan bilang “mau pesan”, sisanya dikerjakan pemiliknya dengan tangan, satu per satu, untuk tiap pesanan.
      </p>
      <p className="mt-3 max-w-120 text-lg font-extrabold md:text-xl">Restu mencoretnya dari daftarmu.</p>
      <p className="mt-5 max-w-120 text-sm">
        94,76% dari perkiraan 4,40 juta usaha <span className="whitespace-nowrap">e-commerce</span> memakai aplikasi pesan. Sumber:{" "}
        <a href={SOURCE} className="font-bold underline decoration-[1.5px] underline-offset-4">
          BPS, Statistik E-Commerce 2024
        </a>
        .
      </p>
    </div>
    <div className="relative isolate">
      <Restu mood="happy" className="absolute right-5 bottom-full -z-10 -mb-22 h-44 lg:right-9 lg:-mb-26 lg:h-52" />
      <div className="daftar-coret bg-kertas px-4 pt-4 pb-4 shadow-kertas md:px-8 md:pt-6 md:pb-6">
        <h3 className="font-bold text-tinta-2">Untuk satu pesanan</h3>
        <ol className="mt-1 grid grid-flow-col grid-cols-2 grid-rows-6 gap-x-3 max-[21.5rem]:grid-cols-1 max-[21.5rem]:grid-rows-12 md:gap-x-8">
          {CHORES.map((chore, index) => (
            <li key={chore} style={{ "--urut": index } as React.CSSProperties} className="flex min-h-10 items-center gap-1.5 border-b-[1.5px] border-garis max-md:text-sm md:min-h-11.5 md:gap-2.5 md:text-lg">
              <span className="w-4 shrink-0 text-right text-sm text-tinta-2 tabular-nums md:w-5">{index + 1}</span>
              <span className="coretan relative font-semibold">{chore}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 font-extrabold md:text-lg">Sisanya untukmu: mengemas, dan memutuskan yang penting.</p>
      </div>
    </div>
  </section>
);
