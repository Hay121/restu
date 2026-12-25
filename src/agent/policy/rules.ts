import type { DiscountRulings } from "../../domain/orders/discount.ts";
import type { DiscountLimits } from "../../domain/orders/draft.ts";
import type { OrderStatus } from "../../domain/orders/list.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";
import { checkBreaker } from "./breaker.ts";
import type { Decision } from "./decision.ts";
import { standingRule } from "./engine.ts";
import type { Mandate } from "./mandate.ts";

const HOUR_MS = 3_600_000;

// Aturan mandat (PRD §5.5). Semuanya fungsi murni: fakta dibaca pemanggilnya dari basis data.

// valueIdr belum dipotong diskon. Kalau dipotong, diskon otomatis bisa meloloskan pesanan besar tanpa dilihat pemilik.
export function orderRule(order: { valueIdr: number; discountPct: number; problem: string | null }, mandate: Mandate): Decision {
  if (order.problem) return { kind: "DENY", ruleId: "MND-ORDER", reason: order.problem };
  // Batasnya bisa diturunkan pemilik sesudah diskonnya diberikan.
  const highest = mandate.discount.hard_max_pct;
  if (order.discountPct > highest) {
    const reason = `Diskon ${order.discountPct}% di draf ini di atas diskon tertinggi, ${highest}%. Simpan ulang drafnya supaya harganya dihitung lagi.`;
    return { kind: "DENY", ruleId: "INV-02", reason };
  }
  const limit = mandate.order.auto_max_idr;
  if (order.valueIdr <= limit) return { kind: "ALLOW", ruleId: "MND-ORDER" };
  return {
    kind: "REQUIRE_APPROVAL",
    ruleId: "MND-ORDER",
    reason: `Nilai pesanan ${formatRupiah(order.valueIdr)} di atas batas otomatis ${formatRupiah(limit)}.`,
    over: { limit: "order", value: order.valueIdr },
  };
}

// Batas atas adalah invarian: pemilik pun tidak bisa menyetujui lebih dari itu lewat agen.
// Yang sudah diputuskan pemilik untuk isi pesanan ini juga mengikat, walau persennya masih di dalam batas otomatis.
export function discountRule(
  { percent, problem, approvedPct, refusedPct }: { percent: number; problem: string | null } & DiscountRulings,
  mandate: Mandate,
): Decision {
  if (problem) return { kind: "DENY", ruleId: "MND-DISC", reason: problem };
  const { auto_max_pct: automatic, hard_max_pct: highest } = mandate.discount;
  if (percent > highest) return { kind: "DENY", ruleId: "INV-02", reason: `Diskon ${percent}% dilarang: paling tinggi ${highest}%.` };
  if (refusedPct !== null && percent >= refusedPct) {
    const reason = `Pemilik sudah menolak diskon ${refusedPct}% untuk isi pesanan ini. Tawarkan pilihan lain.`;
    return { kind: "DENY", ruleId: "MND-DISC", reason };
  }
  if (approvedPct !== null && percent > approvedPct) {
    return { kind: "REQUIRE_APPROVAL", ruleId: "MND-DISC", reason: `Pemilik menetapkan diskon ${approvedPct}% untuk isi pesanan ini.` };
  }
  if (percent <= automatic) return { kind: "ALLOW", ruleId: "MND-DISC" };
  return { kind: "REQUIRE_APPROVAL", ruleId: "MND-DISC", reason: `Di atas batas diskon otomatis ${automatic}%.`, over: { limit: "discount", value: percent } };
}

// Untuk diskon lama yang ikut ke draf berikutnya. Bila diskon sekarang selalu perlu restu, tidak ada yang otomatis.
export const discountLimits = (mandate: Mandate): DiscountLimits => ({
  automaticPct: standingRule({ name: "apply_discount", risk: "write_internal" }, mandate) ? 0 : mandate.discount.auto_max_pct,
  highestPct: mandate.discount.hard_max_pct,
});

type Refund = { amountIdr: number; paidIdr: number; refusals: number; isMission: boolean; isManual: boolean };

// INV-03 berlaku juga untuk jumlah yang diubah pemilik di kartunya. refusals: berapa kali pemilik menolak refund pesanan ini.
// isManual: uangnya dulu masuk ke rekening pemilik, jadi ia sendiri yang harus mengirimnya, berapa pun nilainya.
export function refundRule(refund: Refund, mandate: Mandate): Decision {
  if (refund.amountIdr > refund.paidIdr) {
    const reason = `Refund ${formatRupiah(refund.amountIdr)} melebihi jumlah yang dibayar, ${formatRupiah(refund.paidIdr)}.`;
    return { kind: "DENY", ruleId: "INV-03", reason };
  }
  if (refund.refusals > 0) {
    return { kind: "REQUIRE_APPROVAL", ruleId: "MND-RFND", reason: "Pemilik pernah menolak refund pesanan ini." };
  }
  // Perintah pemilik bisa salah dipahami model. Kartunya yang memastikan jumlah dan pesanannya.
  if (refund.isMission) return { kind: "REQUIRE_APPROVAL", ruleId: "MND-RFND", reason: "Refund lewat misi selalu perlu restu." };
  if (refund.isManual) return { kind: "REQUIRE_APPROVAL", ruleId: "MND-RFND", reason: "Uangnya masuk ke rekening pemilik, jadi hanya pemilik yang bisa mengirimnya kembali." };
  const limit = mandate.refund.auto_max_idr;
  if (refund.amountIdr <= limit) return { kind: "ALLOW", ruleId: "MND-RFND" };
  const reason = limit > 0 ? `Di atas batas refund otomatis ${formatRupiah(limit)}.` : "Setiap refund perlu restu.";
  return { kind: "REQUIRE_APPROVAL", ruleId: "MND-RFND", reason, over: { limit: "refund", value: refund.amountIdr } };
}

// INV-05: selain penyedia pembayarannya, hanya pemilik yang bisa memastikan uangnya sudah masuk. Jadi tidak pernah otomatis,
// berapa pun nilainya dan di tingkat mana pun.
export const manualPaymentRule = ({ code, isPaidAtProvider }: { code: string; isPaidAtProvider: boolean }): Decision =>
  isPaidAtProvider
    ? { kind: "DENY", ruleId: "MND-PAY", reason: `Penyedia pembayaran sudah menerima uang ${code}, jadi pemilik tidak perlu ditanya. Panggil check_payment_status supaya pesanannya tercatat lunas.` }
    : { kind: "REQUIRE_APPROVAL", ruleId: "MND-PAY", reason: "Penyedianya belum mencatat uang masuk, dan gambar bisa dipalsukan. Cocokkan dulu dengan mutasi rekening toko." };

// Membatalkan pesanan yang sudah dibayar berarti mengeluarkan uang. Jalannya hanya satu, yaitu refund, supaya batas dan
// kartunya tidak bisa dilewati lewat pintu lain.
const NOT_CANCELLABLE: Record<Exclude<OrderStatus, "draft" | "awaiting_payment">, (code: string) => string> = {
  paid: (code) => `${code} sudah dibayar, jadi membatalkannya berarti mengembalikan uangnya. Ajukan dengan issue_refund.`,
  processing: (code) => `${code} sudah dibayar dan kurirnya sudah dipesan. Ajukan dengan issue_refund; kurirnya ikut dibatalkan.`,
  shipped: (code) => `${code} sudah dibawa kurir, jadi tidak bisa dibatalkan. Kalau ada masalah, tanyakan ke pemilik dengan ask_owner.`,
  delivered: (code) => `${code} sudah sampai, jadi tidak bisa dibatalkan. Kalau ada masalah, tanyakan ke pemilik dengan ask_owner.`,
  cancelled: (code) => `${code} memang sudah dibatalkan.`,
  refunded: (code) => `Dana ${code} sudah dikembalikan, dan pesanannya sudah ditutup.`,
};

export const cancelRule = ({ code, status }: { code: string; status: OrderStatus }): Decision =>
  status === "draft" || status === "awaiting_payment"
    ? { kind: "ALLOW", ruleId: "MND-CANCEL" }
    : { kind: "DENY", ruleId: "MND-CANCEL", reason: NOT_CANCELLABLE[status](code) };

const MAX_FOLLOW_UPS = 3;

// topic: yang masih ditunggu dari pesanannya. waitingUntil: jadwal yang sudah ada. Batas banyaknya menjaga supaya satu
// pelanggan tidak terus dikejar agen; sesudah itu pemilik yang memutuskan.
export function followUpRule({ code, topic, waitingUntil, times }: { code: string; topic: string | null; waitingUntil: Date | null; times: number }): Decision {
  const refuse = (reason: string): Decision => ({ kind: "DENY", ruleId: "MND-JADWAL", reason });
  if (!topic) return refuse(`Tidak ada yang bisa ditindaklanjuti dari ${code}: pesanannya tidak sedang menunggu pembayaran atau kiriman.`);
  if (waitingUntil) return refuse(`Tindak lanjut ${code} sudah dijadwalkan ${formatWib(waitingUntil)}.`);
  if (times >= MAX_FOLLOW_UPS) return refuse(`${code} sudah dijadwalkan ${MAX_FOLLOW_UPS} kali. Selanjutnya pemilik yang memutuskan.`);
  return { kind: "ALLOW", ruleId: "MND-JADWAL" };
}

const MAX_CANCELLED = 2;

// costIdr: ongkirnya sekarang. paidIdr: yang sudah dibayar pelanggan. hasLeftStore: kiriman sebelumnya batal sesudah
// barangnya dibawa kurir.
type Parcel = { costIdr: number; paidIdr: number; cancelledTimes: number; hasLeftStore: boolean; isStoppedByStore: boolean };

export function courierRule({ costIdr, paidIdr, cancelledTimes, hasLeftStore, isStoppedByStore }: Parcel, { shipping }: Mandate): Decision {
  const extraIdr = costIdr - paidIdr;
  const ask = (reason: string) => ({ kind: "REQUIRE_APPROVAL", ruleId: "MND-SHIP", reason }) as const;
  if (extraIdr > shipping.cost_tolerance_idr) {
    const reason = `Ongkirnya sekarang ${formatRupiah(costIdr)}, lebih mahal ${formatRupiah(extraIdr)} dari yang dibayar pelanggan.`;
    return { ...ask(reason), over: { limit: "shipping", value: extraIdr } };
  }
  if (isStoppedByStore) return ask("Kurir sebelumnya dibatalkan toko karena dananya akan dikembalikan. Pastikan barangnya memang jadi dikirim.");
  if (hasLeftStore) return ask("Paket sebelumnya batal sesudah dibawa kurir. Pastikan barangnya sudah kembali dan masih utuh.");
  if (cancelledTimes >= MAX_CANCELLED) return ask(`Kurir untuk pesanan ini sudah batal ${cancelledTimes} kali.`);
  if (!shipping.auto_book_when_paid) return ask("Di Batas Kuasa, kurir tidak dipesan otomatis.");
  return { kind: "ALLOW", ruleId: "MND-SHIP" };
}

// before dan after: stok di katalog, termasuk yang dipesan tetapi belum dibayar (reserved).
export function stockRule(changes: { name: string; before: number; after: number; reserved: number }[], { stock }: Mandate): Decision {
  const short = changes.filter(({ after, reserved }) => after < reserved);
  if (short.length > 0) {
    const list = short.map(({ name, after, reserved }) => `${name} menjadi ${after}, padahal ${reserved} sudah dipesan`).join("; ");
    return { kind: "DENY", ruleId: "INV-07", reason: `Stok tidak boleh di bawah yang sudah dipesan pelanggan: ${list}. Keluarkan dengan skip_skus, lalu sebut di laporanmu.` };
  }
  const limit = stock.auto_adjust_max_units;
  const largest = Math.max(...changes.map(({ before, after }) => Math.abs(after - before)));
  if (largest <= limit) return { kind: "ALLOW", ruleId: "MND-STOCK" };
  const reason = limit > 0 ? `Selisih terbesarnya ${largest}, di atas batas otomatis ${limit}.` : "Setiap perubahan stok perlu restu.";
  return { kind: "REQUIRE_APPROVAL", ruleId: "MND-STOCK", reason };
}

// Pertanyaan selalu sampai ke pemilik di tingkat mana pun, karena yang dicari memang jawabannya.
export const questionRule = (): Decision => ({ kind: "REQUIRE_APPROVAL", ruleId: "TANYA-PEMILIK", reason: "Hanya pemilik yang bisa menjawabnya." });

// recipientsToday: yang sudah dikirimi hari ini ditambah yang diminta sekarang. Sekringnya diperiksa di sini, karena mesin
// kebijakan hanya memeriksa sekring untuk aksi yang berjalan otomatis.
export const bulkRule = (recipientsToday: number, mandate: Mandate): Decision =>
  checkBreaker({ fuse: "bulk_recipients_per_day", total: recipientsToday }, mandate) ?? {
    kind: "REQUIRE_APPROVAL",
    ruleId: "MND-BULK",
    reason: "Pesan yang dimulai toko selalu perlu restu.",
  };

// Boleh tidaknya sebuah pesan keluar tanpa dibaca pemilik dulu. Berlaku juga untuk kalimat tetap dari sistem.
export const mayMessage = (mandate: Mandate) => standingRule({ name: "send_customer_message", risk: "external_comm" }, mandate) === null;

export function messageRule(
  customer: { isBlocked: boolean; lastActiveAt: Date | null; now: Date }, // Kapan ia terakhir menulis atau membayar.
  mandate: Mandate,
): Decision {
  if (customer.isBlocked) {
    return { kind: "DENY", ruleId: "MND-MSG", reason: "Pelanggan ini diblokir." };
  }
  const hours = mandate.messaging.active_window_hours;
  const isActive = customer.lastActiveAt && customer.now.getTime() - customer.lastActiveAt.getTime() <= hours * HOUR_MS;
  if (isActive) return { kind: "ALLOW", ruleId: "MND-MSG" };
  return {
    kind: "REQUIRE_APPROVAL",
    ruleId: "MND-MSG",
    reason: `Pelanggan tidak menulis atau membayar dalam ${hours} jam terakhir.`,
  };
}
