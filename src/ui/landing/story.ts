import type { DiscountForm } from "@/db/schema";
import { applyDiscount, formatRupiah } from "@/lib/money";
import type { Control } from "@/ui/control";

// Permintaan yang dimainkan di halaman depan, ditulis tetap supaya halamannya tidak memerlukan server. Tes halaman-depan
// memastikan pesan, harga, dan batasnya sama dengan toko demo.
export const ORDER_CODE = "KTH-1017";
export const CUSTOMER_SAYS = "Kak, aku ambil Halimun 5 bungkus ya. Diskon 20% dong, kan udah langganan.";
const COFFEE = { qty: 5, name: "Kopi Arabika Halimun 200 g", totalIdr: 425_000 };
export const FORM = {
  field: "percent",
  value: 20,
  autoMax: 10,
  max: 30,
  currentPct: 0,
  items: [COFFEE],
  subtotalIdr: COFFEE.totalIdr,
  shippingCostIdr: 10_000,
  costIdr: 263_500,
} satisfies DiscountForm;
export const OWNER = { name: "Rina", time: "16.41" };

// asking: menunggu pengunjung. stamping: capnya sedang dihantamkan. replying: Restu melanjutkan. done: balasannya terkirim.
export type Step = "asking" | "stamping" | "replying" | "done";
export type Play = { step: Step; percent: number; isApproved: boolean };

const priceAt = (discountPct: number) => applyDiscount({ ...FORM, discountPct });

// Ucapan sosok Restu, mengikuti mistar yang digeser dan keputusannya.
export function restuSays({ step, percent, isApproved }: Play): string {
  if (step === "done") return "Itu baru contoh. Mau lihat aku bekerja sungguhan?";
  if (step !== "asking") return isApproved ? "Terima\u00a0kasih. Dimas langsung kukabari." : "Baik. Dimas kutawari harga yang berlaku.";
  if (percent <= FORM.autoMax) return `Kalau cuma ${percent}%, aku boleh memutuskan sendiri.`;
  if (percent > FORM.value) return `${percent}%? Lebih dari yang Dimas minta. Boleh?`;
  return percent === FORM.value ? `Permisi, Dimas minta diskon ${percent}%. Boleh?` : `Jadi ${percent}% untuk Dimas. Boleh?`;
}

export const verdictOf = ({ isApproved }: Play) => (isApproved ? "Direstui. Restu melanjutkan." : "Ditolak. Restu akan menawarkan pilihan lain ke pelanggan.");

// Balasan yang masuk ke ponsel Dimas, dengan nota merah muda di tengahnya.
export function replyTo({ percent, isApproved }: Play) {
  const discountPct = isApproved ? percent : 0;
  const { discountIdr, totalIdr } = priceAt(discountPct);
  return {
    opening: isApproved
      ? `Kabar baik, Kak! Diskon ${percent}% bisa kuberikan. Rinciannya:`
      : "Maaf, Kak, diskon sebesar itu belum bisa kami berikan. Harga yang berlaku sekarang:",
    lines: [
      { label: `${COFFEE.qty} Halimun`, amount: formatRupiah(COFFEE.totalIdr) },
      ...(isApproved ? [{ label: `Diskon ${percent}%`, amount: formatRupiah(-discountIdr) }] : []),
      { label: "Ongkir", amount: formatRupiah(FORM.shippingCostIdr) },
    ],
    total: formatRupiah(totalIdr),
    closing: isApproved ? null : "Mau dilanjutkan dengan harga ini, atau jumlahnya mau diubah?", // null: diikuti tautan bayar.
  };
}

type TrailGroup = { control: Control; label?: string; lines: { title: string; detail?: string }[] };

const BEFORE: TrailGroup[] = [
  {
    control: "auto",
    lines: [
      { title: "Dimas Aryo pernah memesan 4 kali", detail: "Pelanggan mengaku langganan, jadi riwayatnya dicek dulu." },
      { title: "Ongkir ke 16680: reguler Rp10.000, instan Rp18.000", detail: "Ongkir dibutuhkan untuk menghitung total." },
      { title: `Draf ${ORDER_CODE}: ${COFFEE.qty} ${COFFEE.name}. Total ${formatRupiah(priceAt(0).totalIdr)}`, detail: "Diskon baru bisa dihitung sesudah drafnya ada." },
    ],
  },
  { control: "ask", lines: [{ title: `Diskon ${FORM.value}% untuk ${ORDER_CODE}`, detail: `Di atas batas diskon otomatis ${FORM.autoMax}%.` }] },
];

// Baris Jejak sampai langkah ini. Keputusannya tercatat lebih dulu, baru yang dikerjakan Restu sesudahnya.
export function trailOf({ step, percent, isApproved }: Play): TrailGroup[] {
  if (step === "asking" || step === "stamping") return BEFORE;
  const total = formatRupiah(priceAt(percent).totalIdr);
  const decision: TrailGroup = isApproved
    ? { control: "blessed", label: `Direstui ${OWNER.name}, ${OWNER.time}`, lines: [{ title: `Diskon ${percent}% untuk ${ORDER_CODE}. Total jadi ${total}` }] }
    : { control: "deny", label: `Ditolak ${OWNER.name}, ${OWNER.time}`, lines: [{ title: `Diskon ${percent}% untuk ${ORDER_CODE}` }] };
  if (step === "replying") return [...BEFORE, decision];
  const after: TrailGroup = {
    control: "auto",
    lines: isApproved
      ? [
          { title: `Tagihan ${ORDER_CODE} sebesar ${total}`, detail: "Harganya sudah pasti, jadi tagihannya bisa dibuat." },
          { title: "Mengirim pesan beserta tautan bayar", detail: "Pelanggan menunggu kabar diskonnya." },
        ]
      : [{ title: "Mengirim balasan ke pelanggan", detail: "Diskonnya tidak bisa diberikan, jadi pelanggan ditawari harga yang berlaku." }],
  };
  return [...BEFORE, decision, after];
}
