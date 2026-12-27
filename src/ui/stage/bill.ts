type Line = { label: string; amountIdr: number };
export type Bill = { before: string; lines: Line[]; totalIdr: number; after: string };

const PRICED = /^(?:[-•*]\s*)?(\S.*?)\s*[:=]?\s+(-?)Rp(\d{1,3}(?:\.\d{3})*)\.?$/;
const TOTAL = /^(?:jadi,? )?total/i;
const DISCOUNT = /^(?:diskon|potongan)/i;

function read(row: string): Line | null {
  const [, label, minus, digits] = PRICED.exec(row.trim()) ?? [];
  if (!label || !digits) return null;
  const amountIdr = Number(digits.replaceAll(".", ""));
  return { label, amountIdr: minus || DISCOUNT.test(label) ? -amountIdr : amountIdr };
}

// Rincian harga di dalam pesan toko, supaya bisa digambar sebagai nota. AI menulis pesannya dengan kata-katanya sendiri, jadi
// yang barisnya tidak berjumlah tepat sama dengan totalnya dianggap bukan nota, dan tampil sebagai teks biasa.
export function readBill(text: string): Bill | null {
  const rows = text.replace(/, (?:jadi )?totalnya:? (?=Rp)/i, "\nTotal ").split("\n");
  const priced = rows.map(read);
  const end = priced.findIndex((row) => row !== null && TOTAL.test(row.label));
  const totalIdr = priced[end]?.amountIdr;
  if (totalIdr === undefined) return null;
  let start = end;
  for (let index = end - 1; index >= 0 && (priced[index] || !rows[index]?.trim()); index -= 1) if (priced[index]) start = index;
  const lines = priced.slice(start, end).filter((row) => row !== null);
  if (lines.length === 0 || lines.reduce((sum, line) => sum + line.amountIdr, 0) !== totalIdr) return null;
  return { before: rows.slice(0, start).join("\n").trim(), lines, totalIdr, after: rows.slice(end + 1).join("\n").trim() };
}
