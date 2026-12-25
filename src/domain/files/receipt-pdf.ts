import type { PDFFont } from "pdf-lib";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";
import type { Receipt } from "./receipt.ts";

const [WIDTH, MIN_HEIGHT] = [420, 595]; // Selebar A5. Panjangnya mengikuti isinya.
const MARGIN = 36;
const INNER = WIDTH - 2 * MARGIN;
const GAP = 12; // Jarak paling dekat antara keterangan dan angkanya.

const METHOD: Record<Receipt["method"], string> = {
  xendit: "Xendit",
  mock: "Simulasi",
  manual: "Ke rekening, dipastikan pemilik toko",
};

type Style = { font?: PDFFont; size?: number; color?: ReturnType<typeof import("pdf-lib").rgb>; align?: "left" | "center" | "right"; width?: number };

export async function drawReceipt(receipt: Receipt): Promise<Buffer> {
  // Dimuat saat dipakai saja, supaya run yang tidak membuat kuitansi tidak ikut menunggu.
  const { degrees, PDFDocument, rgb, StandardFonts } = await import("pdf-lib");
  const hex = (code: string) => rgb(...([0, 2, 4].map((at) => Number.parseInt(code.slice(at, at + 2), 16) / 255) as [number, number, number]));
  const [INK, SOFT, LINE, GREEN] = ["1b2433", "55606f", "e6dfd3", "0b7a5b"].map(hex); // Warna Restu di globals.css.

  const doc = await PDFDocument.create();
  doc.setTitle(`Kuitansi ${receipt.orderCode}`, { showInWindowTitleBar: true });
  doc.setLanguage("id");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(regular.getCharacterSet());
  const page = doc.addPage([WIDTH, MIN_HEIGHT]);
  let y = 0; // Digambar turun dari nol. Tinggi kertasnya baru diketahui di akhir.

  function write(text: string, { font = regular, size = 10, color = INK, align = "left", width = INNER }: Style = {}) {
    const widthOf = (part: string) => font.widthOfTextAtSize(part, size);
    for (const line of wrap(printable(text, known), width, widthOf)) {
      y -= size * 1.45;
      const space = INNER - widthOf(line);
      page.drawText(line, { font, size, color, y, x: MARGIN + { left: 0, center: space / 2, right: space }[align] });
    }
  }
  // Keterangan di kiri dan isinya di kanan, masing-masing di kolomnya sendiri.
  function pair(label: string, value: string, style: Style = {}) {
    const start = y;
    write(label, { color: SOFT, ...style, width: INNER * 0.4 - GAP });
    const end = y;
    y = start;
    write(value, { ...style, align: "right", width: INNER * 0.6 });
    y = Math.min(y, end) - 3;
  }
  function rule() {
    y -= 10;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: WIDTH - MARGIN, y }, color: LINE, thickness: 1 });
    y -= 4;
  }

  const { store, items, discountPct, discountIdr, refundedIdr } = receipt;
  if (receipt.isSimulated) {
    page.drawRectangle({ x: MARGIN, y: -28, width: INNER, height: 28, borderColor: INK, borderWidth: 1.5 });
    y = -2;
    write("SIMULASI — bukan bukti pembayaran sungguhan", { font: bold, size: 11, align: "center" });
    y -= 28;
  }
  write(store.name, { font: bold, size: 18 });
  write([store.address, store.phone].filter(Boolean).join(", "), { size: 9, color: SOFT });
  y -= 18;
  write(`Kuitansi ${receipt.orderCode}`, { font: bold, size: 13 });
  y -= 4;
  pair("Pelanggan", printable(receipt.customerName, known) || "Pelanggan");
  pair("Dibayar", formatWib(receipt.paidAt));
  pair("Cara bayar", METHOD[receipt.method]);
  rule();
  for (const { name, qty, unitPriceIdr } of items) {
    write(name, { font: bold });
    pair(`${qty} x ${formatRupiah(unitPriceIdr)}`, formatRupiah(qty * unitPriceIdr));
    y -= 3;
  }
  rule();
  pair("Subtotal", formatRupiah(receipt.subtotalIdr));
  if (discountIdr > 0) pair(`Diskon ${discountPct}%`, formatRupiah(-discountIdr));
  pair("Ongkir", formatRupiah(receipt.shippingCostIdr));
  y -= 4;
  pair("Total dibayar", formatRupiah(receipt.paidIdr), { font: bold, size: 13, color: INK });
  if (refundedIdr > 0) pair("Sudah dikembalikan", formatRupiah(-refundedIdr));

  // Cap miring, seperti cap di Kartu Restu.
  const tilt = { color: GREEN, rotate: degrees(8) };
  y -= 62;
  page.drawRectangle({ x: MARGIN + 4, y, width: 92, height: 32, borderColor: GREEN, borderWidth: 2, rotate: tilt.rotate });
  page.drawText("LUNAS", { ...tilt, font: bold, size: 20, x: MARGIN + 14, y: y + 11 });
  y -= 18;
  write(`Dibuat otomatis dari catatan toko, ${formatWib(receipt.issuedAt)}.`, { size: 8, color: SOFT });

  const height = Math.max(MIN_HEIGHT, 2 * MARGIN - y);
  page.setHeight(height);
  page.translateContent(0, height - MARGIN);
  return Buffer.from(await doc.save());
}

// Huruf bawaan PDF hanya mengenal abjad Latin. Yang di luar itu, misalnya emoji di nama pelanggan, dilewati.
function printable(text: string, known: Set<number>): string {
  const keep = (char: string) => (known.has(char.codePointAt(0) ?? 0) ? char : "");
  const plain = [...text.replace(/\s+/g, " ")].map((char) => keep(char) || [...char.normalize("NFKD")].map(keep).join(""));
  return plain.join("").replace(/ {2,}/g, " ").trim();
}

// Dipecah di antara kata. Kata yang lebih panjang daripada barisnya dipotong di tengah.
function wrap(text: string, width: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const char of text) {
    if (widthOf(line + char) > width) {
      const cut = char === " " ? line.length : line.lastIndexOf(" ") + 1 || line.length;
      lines.push(line.slice(0, cut).trimEnd());
      line = line.slice(cut);
    }
    line = (line + char).trimStart();
  }
  return [...lines, line];
}
