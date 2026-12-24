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

// Pemeriksaan terakhir sebelum pesan sampai ke pelanggan. Mengembalikan alasan penolakan, atau null bila aman.
// Tautan ditempelkan server, dan setiap nominal harus pernah diberikan server ke model (INV-01).
export function outboundProblem(text: string, knownAmounts: Set<number>): string | null {
  if (LINK.test(text)) {
    return "Jangan menulis tautan. Isi payment_link_for supaya sistem menempelkan tautan bayarnya.";
  }
  const unknown = [...text.matchAll(AMOUNT)].find((match) => !knownAmounts.has(readAmount(match)));
  if (!unknown) return null;
  return (
    `Nominal "${unknown[0].trim()}" tidak ada di hasil tool. Tulis harga, ongkir, dan total persis seperti di hasil tool, ` +
    "dan jangan mengulang nominal yang hanya disebut pelanggan."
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

// Nominal di hasil tool selalu berada di kolom yang namanya berakhiran _idr.
export function collectAmounts(value: unknown): number[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    key.endsWith("_idr") && typeof inner === "number" ? [inner] : collectAmounts(inner),
  );
}
