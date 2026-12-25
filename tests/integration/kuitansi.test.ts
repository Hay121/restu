import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/kuitansi/[token]/route";
import { files } from "@/db/schema";
import { readReceipt, saveReceipt } from "@/domain/files/receipt";
import { receiptPath } from "@/domain/files/receipt-link";
import { drawReceipt } from "@/domain/files/receipt-pdf";
import { readPdf } from "../unit/pdf-text";
import { freshStore, readOrderByCode } from "./agent-helpers";

const { storeId, inStore, startRun } = freshStore();

// Pelanggan membukanya dari chat, tanpa sesi.
const open = (path: string) => GET(new Request(`http://localhost:3000${path}`), { params: Promise.resolve({ token: path.replace("/kuitansi/", "") }) });
const pathOf = (id: string, tenantId = storeId()) => receiptPath({ tenantId, id });
const saveFile = async (file: Partial<typeof files.$inferInsert>) => {
  const [saved] = await inStore((tx) => tx.insert(files).values({ tenantId: storeId(), kind: "receipt", name: "kuitansi-KTH-1015.pdf", mime: "application/pdf", content: Buffer.from("isi"), ...file }).returning());
  return saved?.id ?? "";
};
const orderId = async (code = "KTH-1015") => (await inStore((tx) => readOrderByCode(tx, code))).id;

describe("membuka kuitansi", () => {
  it("terbuka tanpa sesi, sebagai PDF yang tampil di peramban", async () => {
    const response = await open(pathOf(await saveFile({ orderId: await orderId() })));
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "application/pdf",
      "content-disposition": 'inline; filename="kuitansi-KTH-1015.pdf"',
      "cache-control": expect.stringContaining("private"),
    });
    expect(await response.text()).toBe("isi");
  });

  it("alamat yang diubah, berkas jenis lain, dan berkas toko lain sama-sama tidak ditemukan", async () => {
    const id = await saveFile({ orderId: await orderId() });
    const path = pathOf(id);
    const report = await saveFile({ kind: "report", name: "rekap.csv", mime: "text/csv" });
    const wrong = [`${path.slice(0, -1)}${path.endsWith("A") ? "B" : "A"}`, "/kuitansi/apa-saja", pathOf(report), pathOf(randomUUID()), pathOf(id, randomUUID())];
    for (const address of wrong) {
      const response = await open(address);
      expect(response.status, address).toBe(404);
      expect(await response.text()).toContain("tidak ditemukan");
    }
  });
});

describe("isi kuitansi dari basis data", () => {
  const draw = async (code: string) =>
    readPdf(await drawReceipt(await inStore(async (tx) => readReceipt(tx, await readOrderByCode(tx, code), new Date("2026-12-25T07:03:00Z")))));

  // Mbak Intan: 2 Cold Brew x 65.000 = 130.000, ongkir 18.000, jadi 148.000.
  it("KTH-1015: angkanya sama dengan yang dibayar", async () => {
    const { lines } = await draw("KTH-1015");
    for (const text of ["Kopi Tepi Hujan", "Kuitansi KTH-1015", "Mbak Intan", "Cold Brew 1 liter", "2 x Rp65.000", "Rp130.000", "Rp18.000", "Rp148.000"]) expect(lines).toContain(text);
    expect(lines[0]).toMatch(/^SIMULASI/);
  });

  // Dimas: 3 Halimun x 85.000 = 255.000, diskon 10% = 25.500, ongkir 10.000, jadi 239.500.
  it("KTH-1008: diskonnya ikut tertulis", async () => {
    const { lines } = await draw("KTH-1008");
    for (const text of ["Rp255.000", "Diskon 10%", "-Rp25.500", "Rp10.000", "Rp239.500"]) expect(lines).toContain(text);
  });

  it("pesanan yang belum lunas tidak punya kuitansi", async () => {
    await expect(draw("KTH-1014")).rejects.toThrow("KTH-1014 belum lunas");
  });

  it("dibuat dua run sekaligus: hanya satu yang tersimpan", async () => {
    const order = await inStore((tx) => readOrderByCode(tx, "KTH-1015"));
    const { runId } = await startRun("Halo", "Mbak Intan");
    const save = (content: string) => inStore((tx) => saveReceipt(tx, { tenantId: storeId(), runId, approvalId: null, order, content: Buffer.from(content) }));
    await Promise.all([save("satu"), save("dua")]);
    expect(await inStore((tx) => tx.$count(files))).toBe(1);
  });
});
