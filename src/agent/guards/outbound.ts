// Angka yang pernah diberikan server ke model: nominal rupiah dan persen diskon. Hanya ini yang boleh disebut ke pelanggan.
export type Figures = { idr: number[]; pct: number[] };

// Alamat situs yang lengkap, domain yang lazim dipakai, dan domain apa pun yang diikuti garis miring ("forms.gle/abc").
const LINK =
  /https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|id|io|me|ly|co|app|link|site|shop|store|online|xyz|info|biz|dev)\b|\b[a-z0-9-]+\.[a-z]{2,}\/\S/i;

const UNITS: Record<string, number> = { rb: 1_000, ribu: 1_000, k: 1_000, jt: 1_000_000, juta: 1_000_000 };
const NUMBER = String.raw`(\d+(?:[.,]\d+)*)`;
const UNIT = String.raw`\s*(rb|ribu|k(?!an)|jt|juta)(?:an)?\b`; // "No. 7 kan, Kak?" bukan 7 ribu.
const NOT_MEASURE = String.raw`(?!(?:[-–][\d.,]+)?\s*(?:g|gr|gram|kg|ml|mdpl|meter)\b)`; // "1.100 gram", "1.200-1.400 mdpl"
const COUNT_WORDS = "satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|seratus|belas|puluh|ratus|setengah";
const AMOUNT = new RegExp(
  [
    String.raw`(?<![a-wyz])(?:rp|idr)\.?\s*${NUMBER}(?:${UNIT})?`, // "Rp85.000", "IDR 85000", "Rp85rb", "2xRp85.000"
    `${NUMBER}${UNIT}`, // "85 ribu", "1,5 juta", "85 ribuan"
    String.raw`(?<![\w.,])(\d{1,3}(?:[.,]\d{3})+)(?!\w)${NOT_MEASURE}`, // "85.000", dan kedua ujung "15.000-20.000"
    String.raw`(?<![\w.,-])(\d{3}00|\d{6,9})(?![\w-])${NOT_MEASURE}`, // "85000". Dengan tanda hubung, itu kode atau nomor telepon.
    String.raw`\b(?:(?:${COUNT_WORDS})\s+(?:rb|ribu|jt|juta|rupiah)(?:an)?|sejuta)\b`, // "dua ratus ribu"
  ].join("|"),
  "gi",
);

// "15%", "15 persen", "dua puluh persen"
const PERCENT = new RegExp(String.raw`(\d+(?:[.,]\d+)?|\b(?:${COUNT_WORDS}))\s*(?:%|persen\b)`, "gi");

// "resi JX-0011223344", "nomor resinya adalah 0012345678". Kode pesanan seperti KTH-1016 boleh mengikuti kata itu.
const WAYBILL = /\bresi\w*(?:\W+[a-z]+){0,2}\W+(?![a-z]{2,4}-\d{4,5}\b)(?=[a-z0-9-]*\d)[a-z0-9-]{6,}/i;

// Isian tool yang meminta tautan atau nomor resinya ditempelkan. Pesan massal tidak punya isian untuk nomor resi.
type AttachFields = { link: string; waybill?: string };
const REPLY_FIELDS: AttachFields = { link: "payment_link_for untuk halaman bayar atau receipt_for untuk kuitansi", waybill: "tracking_for" };

// Pemeriksaan terakhir sebelum pesan sampai ke pelanggan. Mengembalikan alasan penolakan, atau null bila aman.
// Tautan dan nomor resi ditempelkan server. Setiap nominal dan persen harus pernah diberikan server ke model (INV-01), jadi diskon
// yang belum disetujui tidak bisa dijanjikan, dan margin di catatan pemilik tidak bisa bocor.
export function outboundProblem(text: string, known: Figures, fields: AttachFields = REPLY_FIELDS): string | null {
  if (LINK.test(text)) return `Jangan menulis tautan. Isi ${fields.link} supaya sistem menempelkannya.`;
  if (WAYBILL.test(text)) {
    return fields.waybill
      ? `Jangan menulis nomor resi. Isi ${fields.waybill} supaya sistem menempelkannya dari catatan kurir.`
      : "Jangan menulis nomor resi. Pesan ini tidak bisa membawanya, jadi cukup sebut keadaan paketnya.";
  }
  const amount = [...text.matchAll(AMOUNT)].find((match) => !known.idr.includes(readAmount(match)));
  if (amount) {
    return (
      `Nominal "${amount[0].trim()}" tidak ada di catatan toko. Tulis harga, ongkir, dan total persis seperti di hasil tool, ` +
      "dan jangan mengulang nominal yang hanya disebut pelanggan."
    );
  }
  const percent = [...text.matchAll(PERCENT)].find(([, number = ""]) => !known.pct.includes(Number(number.replace(",", "."))));
  if (!percent) return null;
  return (
    `Persen "${percent[0]}" tidak ada di catatan toko. Sebut hanya discount_pct dari hasil apply_discount yang berhasil. ` +
    "Kalau diskonnya tidak diberikan, sampaikan tanpa menulis persennya."
  );
}

// "85.000", "85,000", dan "85.000,00" dibaca 85000. Dengan satuan, tanda bacanya berarti desimal: "1,5 juta".
// Nominal yang ditulis dengan kata tidak dibaca sama sekali: hasilnya NaN, jadi ditolak.
function readAmount([, rpNumber, rpUnit, number, unit, grouped, plain]: RegExpMatchArray): number {
  const digits = rpNumber ?? number ?? grouped ?? plain ?? "NaN";
  const factor = UNITS[(rpUnit ?? unit ?? "").toLowerCase()];
  if (factor) return Math.round(Number(digits.replace(",", ".")) * factor);
  return Number(digits.replaceAll(/[.,](?=\d{3}(?!\d))/g, "").split(",")[0]);
}

// Di hasil tool, nominal selalu berada di kolom berakhiran _idr dan persen diskon di kolom berakhiran _pct.
export function collectFigures(value: unknown, found: Figures = { idr: [], pct: [] }): Figures {
  if (typeof value !== "object" || value === null) return found;
  for (const [key, inner] of Object.entries(value)) {
    if (typeof inner !== "number") collectFigures(inner, found);
    else if (key.endsWith("_idr")) found.idr.push(inner);
    else if (key.endsWith("_pct")) found.pct.push(inner);
  }
  return found;
}
