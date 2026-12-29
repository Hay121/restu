// BPS, Statistik E-Commerce 2024. Satu usaha bisa berjualan di beberapa tempat, jadi jumlahnya lebih dari 100%.
const SOURCE = "https://www.bps.go.id/id/publication/2025/11/28/647323224ecc656c2933571b/statistik-e-commerce-2024.html";
const CHANNELS = [
  { name: "Aplikasi pesan", percent: 94.76 },
  { name: "Media sosial", percent: 29.66 },
  { name: "Marketplace", percent: 17.23 },
];
const percentage = new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 2 });

// Kenapa Restu dibuat, dengan hitungan yang digambar sebagai turus seperti di buku warung.
export const WhyChat = () => (
  <section aria-labelledby="kenapa-chat" className="mt-14 grid gap-x-14 gap-y-6 lg:mt-18 lg:grid-cols-[5fr_6fr] lg:items-center">
    <div>
      <h2 id="kenapa-chat" className="text-2xl font-extrabold tracking-[-0.02em] text-balance lg:text-3xl">
        Di Indonesia, hampir semua toko online berjualan lewat chat.
      </h2>
      <p className="mt-2.5 max-w-120 md:text-[1.0625rem]">
        Di marketplace, keranjang, pembayaran, dan resi sudah otomatis. Di chat, pemiliknya menghitung, menagih, dan memesan kurir dengan tangan untuk tiap pesanan. Bagian itulah yang dikerjakan Restu.
      </p>
    </div>
    <figure>
      <ul className="grid gap-y-3.5">
        {CHANNELS.map(({ name, percent }) => (
          <li key={name}>
            <p className="font-semibold">
              <strong className="mr-1 text-xl font-extrabold tabular-nums">{percentage.format(percent / 100)}</strong> {name}
            </p>
            <Tally count={Math.round(percent)} />
          </li>
        ))}
      </ul>
      <figcaption className="mt-3.5 text-sm">
        Satu garis, satu dari 100 usaha <span className="whitespace-nowrap">e-commerce</span>. Satu usaha bisa berjualan di beberapa tempat. Sumber:{" "}
        <a href={SOURCE} className="font-bold underline decoration-[1.5px] underline-offset-4">
          BPS, Statistik E-Commerce 2024
        </a>
        , perkiraan untuk 4,40 juta usaha.
      </figcaption>
    </figure>
  </section>
);

const BUNDLE = 20; // Lebar satu ikat lima garis beserta jaraknya. Dua puluh ikat berarti 100.
const LEANS = [0.6, -0.3, 0.2, -0.7, 0.4, 0, -0.5]; // Garis tangan tidak pernah tegak persis.

// Empat garis tegak, lalu yang kelima melintang. Semua barisnya memakai skala yang sama, jadi panjangnya bisa dibandingkan.
function Tally({ count }: { count: number }) {
  const path = Array.from({ length: count }, (_, index) => {
    const left = Math.floor(index / 5) * BUNDLE, place = index % 5, lean = LEANS[index % LEANS.length]!;
    return place === 4 ? `M${left - 1.5} ${15 + lean}L${left + 14} ${6 - lean}` : `M${left + 1.5 + place * 3.5 + lean} ${2 + lean}L${left + 1.5 + place * 3.5} ${20 + lean}`;
  }).join("");
  return (
    <svg viewBox="-3 0 400 22" className="mt-1 block w-full" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden>
      <path data-turus d={path} />
    </svg>
  );
}
