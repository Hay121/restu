import type { PDFFont } from "pdf-lib";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";
import type { Receipt } from "./receipt.ts";

const [WIDTH, MIN_HEIGHT] = [420, 595]; // Selebar A5. Panjangnya mengikuti isinya.
const MARGIN = 36;
const INNER = WIDTH - 2 * MARGIN;
const GAP = 12; // Jarak paling dekat antara keterangan dan angkanya.
const LEADING = 1.45; // Tinggi baris dibanding ukuran hurufnya.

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
  const [INK, WHITE, PINK, GREEN] = ["0c2a26", "fffefa", "f7c6ce", "0b7a5b"].map(hex); // Warna tinta, kertas, salinan, dan restu di globals.css.

  const doc = await PDFDocument.create();
  doc.setTitle(`Kuitansi ${receipt.orderCode}`, { showInWindowTitleBar: true });
  doc.setLanguage("id");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(regular.getCharacterSet());
  const page = doc.addPage([WIDTH, MIN_HEIGHT]);
  let y = 0; // Digambar turun dari nol. Tinggi kertasnya baru diketahui di akhir.

  // Lembar merah muda, seperti salinan pelanggan di aplikasinya. Dibuat jauh lebih panjang daripada isinya; sisanya di luar halaman.
  page.drawRectangle({ x: 0, y: MARGIN - 20_000, width: WIDTH, height: 20_000, color: PINK });
  for (let x = 7; x < WIDTH; x += 14) page.drawCircle({ x, y: MARGIN, size: 4, color: WHITE });

  function write(text: string, { font = regular, size = 10, color = INK, align = "left", width = INNER }: Style = {}) {
    const widthOf = (part: string) => font.widthOfTextAtSize(part, size);
    for (const line of wrap(printable(text, known), width, widthOf)) {
      y -= size * LEADING;
      const space = INNER - widthOf(line);
      page.drawText(line, { font, size, color, y, x: MARGIN + { left: 0, center: space / 2, right: space }[align] });
    }
  }
  // Keterangan di kiri dan isinya di kanan, masing-masing di kolomnya sendiri. Di samping angka yang besar, keterangannya tetap
  // kecil dan segaris dengannya.
  function pair(label: string, value: string, style: Style = {}) {
    const start = y;
    const { size = 10 } = style;
    const labelSize = Math.min(size, 13);
    y -= (size - labelSize) * LEADING;
    write(label, { ...style, size: labelSize, width: INNER * 0.4 - GAP });
    const end = y;
    y = start;
    write(value, { ...style, align: "right", width: INNER * 0.6 });
    y = Math.min(y, end) - 3;
  }
  function rule(thickness = 0.75) {
    y -= 10;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: WIDTH - MARGIN, y }, color: INK, thickness, ...(thickness < 1 && { dashArray: [3, 3] }) });
    y -= 4;
  }

  const { store, items, discountPct, discountIdr, refundedIdr } = receipt;
  if (receipt.isSimulated) {
    page.drawRectangle({ x: MARGIN, y: -28, width: INNER, height: 28, color: INK });
    y = -2;
    write("SIMULASI — bukan bukti pembayaran sungguhan", { font: bold, size: 11, align: "center", color: WHITE });
    y -= 18;
  }
  write(store.name, { font: bold, size: 24 });
  write([store.address, store.phone].filter(Boolean).join(", "), { size: 9 });
  rule(1.5);
  y -= 6;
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
  rule(1.5);
  pair("Total dibayar", formatRupiah(receipt.paidIdr), { font: bold, size: 26 });
  if (refundedIdr > 0) pair("Sudah dikembalikan", formatRupiah(-refundedIdr));

  // Cap miring berbingkai ganda, seperti cap di Kartu Restu. Isinya ikut berputar pada sudut kiri bawahnya.
  const TILT = 8;
  const [cos, sin] = [Math.cos((TILT * Math.PI) / 180), Math.sin((TILT * Math.PI) / 180)];
  y -= 88;
  const stamp = { x: WIDTH - MARGIN - 160, y, rotate: degrees(TILT) };
  page.drawSvgPath(roundedBox(0, 14), { ...stamp, borderColor: GREEN, borderWidth: 4 });
  page.drawSvgPath(roundedBox(6, 9), { ...stamp, borderColor: GREEN, borderWidth: 1.2 });
  const press = (words: string, size: number, up: number) => {
    const along = (STAMP_WIDTH - bold.widthOfTextAtSize(words, size)) / 2;
    page.drawText(words, { font: bold, size, color: GREEN, rotate: stamp.rotate, x: stamp.x + along * cos - up * sin, y: stamp.y + along * sin + up * cos });
  };
  press("LUNAS", 31, 26);
  press(formatWib(receipt.paidAt), 8, 13);
  y -= 14;
  write(`Dibuat otomatis dari catatan toko, ${formatWib(receipt.issuedAt)}.`, { size: 8 });

  const height = Math.max(MIN_HEIGHT, 2 * MARGIN - y);
  for (let x = 0; x < WIDTH; x += 14) page.drawSvgPath("M0 0 7-8 14 0z", { x, y: MARGIN - height, color: WHITE }); // Tepi sobekan.
  page.setHeight(height);
  page.translateContent(0, height - MARGIN);
  return Buffer.from(await doc.save());
}

const [STAMP_WIDTH, STAMP_HEIGHT] = [152, 60];

// Kotak bersudut bulat sebesar capnya, dikecilkan sebanyak inset. Titik nolnya di sudut kiri bawah.
function roundedBox(inset: number, radius: number): string {
  const [left, right, top, bottom] = [inset, STAMP_WIDTH - inset, inset - STAMP_HEIGHT, -inset];
  const corner = (x: number, y: number) => `A${radius} ${radius} 0 0 1 ${x} ${y}`;
  return `M${left + radius} ${top}H${right - radius}${corner(right, top + radius)}V${bottom - radius}${corner(right - radius, bottom)}H${left + radius}${corner(left, bottom - radius)}V${top + radius}${corner(left + radius, top)}z`;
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
