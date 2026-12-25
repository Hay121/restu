import { describe, expect, it } from "vitest";
import type { Receipt } from "@/domain/files/receipt";
import { drawReceipt } from "@/domain/files/receipt-pdf";
import { readPdf } from "./pdf-text";

// Skenario 1: 2 Halimun dan 1 keripik talas ke Tebet. 2 x 85.000 + 22.000 = 192.000, ditambah ongkir 12.000 = 204.000.
const RECEIPT: Receipt = {
  store: { name: "Kopi Tepi Hujan", address: "Jl. Contoh No. 1, Bogor Tengah", phone: "0812-0000-0100" },
  orderCode: "KTH-1016",
  customerName: "Sari Wulandari",
  paidAt: new Date("2026-12-25T07:02:00Z"),
  issuedAt: new Date("2026-12-25T07:03:00Z"),
  method: "xendit",
  isSimulated: false,
  items: [
    { name: "Keripik Talas 150 g", qty: 1, unitPriceIdr: 22_000 },
    { name: "Kopi Arabika Halimun 200 g", qty: 2, unitPriceIdr: 85_000 },
  ],
  subtotalIdr: 192_000,
  discountPct: 0,
  discountIdr: 0,
  shippingCostIdr: 12_000,
  paidIdr: 204_000,
  refundedIdr: 0,
};
const draw = async (change: Partial<Receipt> = {}) => readPdf(await drawReceipt({ ...RECEIPT, ...change }));

describe("isi kuitansi", () => {
  it("memuat toko, pesanan, waktu WIB, isi, dan jumlah yang dibayar", async () => {
    const { lines, pages, title } = await draw();
    expect([pages, title]).toEqual([1, "Kuitansi KTH-1016"]);
    for (const text of ["Kopi Tepi Hujan", "Kuitansi KTH-1016", "Sari Wulandari", "25 Des 2026, 14.02 WIB", "Xendit", "LUNAS"]) expect(lines).toContain(text);
    expect(lines.join(" ")).toContain("Jl. Contoh No. 1, Bogor Tengah");
    expect(lines.join(" ")).toContain("0812-0000-0100");
    const start = lines.indexOf("Keripik Talas 150 g");
    expect(lines.slice(start, start + 12)).toEqual([
      "Keripik Talas 150 g", "1 x Rp22.000", "Rp22.000",
      "Kopi Arabika Halimun 200 g", "2 x Rp85.000", "Rp170.000",
      "Subtotal", "Rp192.000",
      "Ongkir", "Rp12.000",
      "Total dibayar", "Rp204.000",
    ]);
  });

  // KTH-1008: 3 x 85.000 = 255.000, diskon 10% = 25.500, ongkir 10.000, jadi 239.500.
  it("diskon dan dana yang sudah dikembalikan tertulis bila ada, dan tidak disebut bila tidak ada", async () => {
    const items = [{ name: "Kopi Arabika Halimun 200 g", qty: 3, unitPriceIdr: 85_000 }];
    const { lines } = await draw({ items, subtotalIdr: 255_000, discountPct: 10, discountIdr: 25_500, shippingCostIdr: 10_000, paidIdr: 239_500, refundedIdr: 85_000 });
    expect(lines.slice(lines.indexOf("Diskon 10%"))).toEqual(expect.arrayContaining(["Diskon 10%", "-Rp25.500", "Rp239.500", "Sudah dikembalikan", "-Rp85.000"]));
    expect((await draw()).lines.join(" ")).not.toMatch(/Diskon|dikembalikan/);
  });

  it("pembayaran simulasi ditandai jelas, dan yang dipastikan pemilik disebut apa adanya", async () => {
    const banner = "SIMULASI — bukan bukti pembayaran sungguhan";
    expect((await draw({ method: "mock", isSimulated: true })).lines[0]).toBe(banner);
    expect((await draw()).lines).not.toContain(banner);
    const manual = (await draw({ method: "manual" })).lines.join(" ");
    expect(manual).toMatch(/dipastikan pemilik toko/i);
    expect(manual).not.toContain("Xendit");
  });

  it.each([
    ["Mbak Intan 🌸🌸", "Mbak Intan"],
    ["𝓡𝓲𝓷𝓪", "Rina"],
    ["Nguyễn\tThị\nHoa", "Nguyen Thi Hoa"],
    ["José “Pepe” Ñandú", "José “Pepe” Ñandú"],
    ["🙏", "Pelanggan"],
    ["山田", "Pelanggan"],
  ])("nama %j ditulis %j, tanpa galat", async (customerName, written) => {
    expect((await draw({ customerName })).lines).toContain(written);
  });

  it("nama dan alamat yang panjang dipecah per baris, tidak keluar kertas dan tidak menimpa angkanya", async () => {
    const long = "Kopi Arabika Halimun Edisi Panen Raya Musim Hujan Giling Halus Kemasan Hadiah 200 g ".repeat(3).trim();
    const customerName = "W".repeat(120);
    const items = Array.from({ length: 30 }, (_, index) => ({ name: `${long} ${index}`, qty: 99, unitPriceIdr: 9_999_999 }));
    const { texts, size, pages } = await draw({ customerName, items, store: { ...RECEIPT.store, address: long } });
    expect(pages).toBe(1);
    for (const { text, x, y, end } of texts) {
      expect(x, text).toBeGreaterThanOrEqual(36);
      expect(end, text).toBeLessThanOrEqual(size.width - 35.9);
      expect(y, text).toBeGreaterThan(20);
      expect(y, text).toBeLessThan(size.height - 36);
    }
    expect(texts.filter(({ text }) => /^W+$/.test(text)).map(({ text }) => text).join("")).toBe(customerName);
    const priced = texts.filter(({ text }) => text.startsWith("99 x"));
    expect(priced).toHaveLength(30);
    for (const { y, end } of priced) expect(texts.find((other) => other.y === y && other.text === "Rp989.999.901")?.x).toBeGreaterThan(end);
  });
});
