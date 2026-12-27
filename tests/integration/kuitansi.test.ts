import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { LlmUnavailableError } from "@/agent/llm/chain";
import { queueEvent } from "@/agent/runtime/events";
import { startMission } from "@/agent/runtime/missions";
import { GET } from "@/app/kuitansi/[token]/route";
import { auditLog, files, orders, payments, refunds } from "@/db/schema";
import { readReceipt, saveReceipt } from "@/domain/files/receipt";
import { receiptPath } from "@/domain/files/receipt-link";
import { drawReceipt } from "@/domain/files/receipt-pdf";
import { readPdf } from "../unit/pdf-text";
import { call, freshStore, readOrderByCode, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, startRun, tryToStart, readRun, readChat, resultsOf, decide } = freshStore();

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
      expect([response.status, response.headers.get("location"), await response.text()], address).toEqual([303, "/kuitansi", ""]);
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

  it("dana yang sudah dikembalikan ikut tertulis, tanpa mengubah jumlah yang dibayar", async () => {
    const id = await orderId("KTH-1008");
    await inStore((tx) => tx.update(payments).set({ refundedIdr: 39_500 }).where(eq(payments.orderId, id)));
    const { lines } = await draw("KTH-1008");
    for (const text of ["Rp239.500", "Sudah dikembalikan", "-Rp39.500"]) expect(lines).toContain(text);
  });

  it("refund yang gagal di penyedianya tidak ditulis sudah dikembalikan", async () => {
    await inStore(async (tx) => tx.update(payments).set({ refundedIdr: 39_500 }).where(eq(payments.orderId, (await readOrderByCode(tx, "KTH-1008")).id)));
    await inStore(async (tx) => {
      const [bill] = await tx.select({ id: payments.id }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1008"));
      await tx.insert(refunds).values({ tenantId: storeId(), paymentId: bill?.id ?? "", reason: "Tes", providerRef: "tes", amountIdr: 39_500, items: [], status: "failed" });
    });
    expect((await draw("KTH-1008")).lines).not.toContain("Sudah dikembalikan");
  });

  it("pesanan yang belum lunas tidak punya kuitansi", async () => {
    await expect(draw("KTH-1014")).rejects.toThrow("KTH-1014 belum lunas");
  });

  it.each(["cancelled", "refunded"] as const)("pesanan yang sudah dibayar tetapi %s tidak dibuatkan kuitansi", async (status) => {
    const id = await orderId("KTH-1008");
    await inStore((tx) => tx.update(orders).set({ status }).where(eq(orders.id, id)));
    await expect(draw("KTH-1008")).rejects.toThrow("sudah batal atau dananya sudah dikembalikan");
  });

  // Di toko demo tidak ada uang sungguhan, dan penyedia simulasi tidak pernah menerima uang, di toko mana pun.
  it.each([
    ["toko demo, lewat Xendit", "sandbox", "xendit", true],
    ["toko sungguhan, lewat simulasi", "real", "mock", true],
    ["toko sungguhan, lewat Xendit", "real", "xendit", false],
  ] as const)("tanda simulasi di %s", async (_, kind, provider, isSimulated) => {
    const become = async (next: string) => void (await owner`update tenants set kind = ${next} where id = ${storeId()}`);
    await become(kind);
    onTestFinished(() => become("sandbox")); // Toko sungguhan tidak bisa dihapus, juga oleh pembersih tes.
    const id = await orderId();
    await inStore((tx) => tx.update(payments).set({ provider }).where(eq(payments.orderId, id)));
    expect(/^SIMULASI/.test((await draw("KTH-1015")).lines[0] ?? "")).toBe(isSimulated);
  });

  it("dibuat dua run sekaligus: hanya satu yang tersimpan", async () => {
    const order = await inStore((tx) => readOrderByCode(tx, "KTH-1015"));
    const { runId } = await startRun("Halo", "Mbak Intan");
    const save = (content: string) => inStore((tx) => saveReceipt(tx, { tenantId: storeId(), runId, approvalId: null, order, content: Buffer.from(content) }));
    await Promise.all([save("satu"), save("dua")]);
    expect(await inStore((tx) => tx.$count(files))).toBe(1);
  });
});

describe("agen membuat kuitansi", () => {
  const make = (code = "KTH-1015") => ({ calls: [call("create_document", { kind: "receipt", order_code: code })] });
  const saved = () => inStore((tx) => tx.select().from(files));
  const issued = () => inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.receipt_issued")));
  // Run yang dimulai pembayaran KTH-1015 milik Mbak Intan.
  async function afterPayment(...turns: Parameters<typeof script>) {
    const run = await tryToStart(await inStore(async (tx) => queueEvent(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, "KTH-1015")).id, trigger: "payment_event" })));
    if (!run) throw new Error("Run peristiwa tidak dibuat.");
    await work(run, script(...turns));
    return run;
  }

  it("angkanya dari basis data, berkasnya milik pesanan dan run itu, dan pembuatannya dicatat", async () => {
    const run = await afterPayment(make());
    const [file, ...others] = await saved();
    expect(others).toEqual([]);
    expect(file).toMatchObject({ kind: "receipt", name: "kuitansi-KTH-1015.pdf", mime: "application/pdf", orderId: await orderId(), runId: run.runId });
    expect((await readPdf(file?.content ?? Buffer.alloc(0))).lines).toEqual(expect.arrayContaining(["Kuitansi KTH-1015", "Rp148.000", "LUNAS"]));
    expect(await issued()).toMatchObject([{ actorType: "agent", actorId: run.runId, entityId: await orderId(), summary: "Kuitansi KTH-1015 dibuat" }]);
    const result = (await readRun(run)).steps.find((step) => step.type === "tool_result");
    expect(result?.payload).toMatchObject({ ok: true, data: { file_name: "kuitansi-KTH-1015.pdf", order_code: "KTH-1015", paid_idr: 148_000 } });
    expect(JSON.stringify(result?.payload)).not.toContain("/kuitansi/"); // Alamatnya hanya ditempelkan sistem di pesannya.
  });

  it("diminta lagi: berkas yang sama yang dipakai, tanpa catatan kedua", async () => {
    const run = await afterPayment(make(), make());
    expect(await resultsOf(run)).toEqual([{ tool: "create_document", code: "ok" }, { tool: "create_document", code: "ok" }]);
    expect([(await saved()).length, (await issued()).length]).toEqual([1, 1]);
  });

  it("pesanan pelanggan lain tidak bisa disentuh, dan yang belum lunas tidak dibuatkan (INV-05, INV-06)", async () => {
    expect(await resultsOf(await afterPayment(make("KTH-1008")))).toEqual([{ tool: "create_document", code: "UNKNOWN_ORDER" }]);
    const mission = await startMission(storeId(), "Buatkan kuitansinya.");
    await work(mission, script(make("KTH-1014"), make("KTH-1008")));
    expect(await resultsOf(mission)).toEqual([{ tool: "create_document", code: "NOT_PAID" }, { tool: "create_document", code: "ok" }]);
    expect((await saved()).map(({ name }) => name)).toEqual(["kuitansi-KTH-1008.pdf"]);
  });

  it("alamatnya ditempelkan sistem di pesan, dan bisa dibuka pelanggan dari chat", async () => {
    await afterPayment(make(), { calls: [send("Makasih Kak, pembayarannya sudah kami terima.", { receipt_for: "KTH-1015" })] });
    const { body = "" } = (await readChat()).at(-1) ?? {};
    const [text, address = ""] = body.split("\n\nKuitansi: http://localhost:3000");
    expect(text).toBe("Makasih Kak, pembayarannya sudah kami terima.");
    const response = await open(address);
    expect(response.status).toBe(200);
    expect((await readPdf(new Uint8Array(await response.arrayBuffer()))).title).toBe("Kuitansi KTH-1015");
  });

  it("pesan yang sudah membawa kuitansinya cukup untuk menutup run tanpa ringkasan", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await afterPayment(make());
    const run = await startRun("Boleh minta kuitansinya, Kak?", "Mbak Intan");
    const answer = script({ calls: [send("Ini kuitansinya, Kak.", { receipt_for: "KTH-1015" })] });
    let turn = 0;
    await work(run, { generate: (request) => ((turn += 1) === 1 ? answer.generate(request) : Promise.reject(new LlmUnavailableError("utama: 404", "broken"))) });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringContaining("Pelanggan sudah dikabari") });
    expect((await readChat()).at(-1)?.sender).toBe("agent"); // Tidak disusul permintaan maaf.
  });

  it("yang belum dibuat atau milik pelanggan lain tidak bisa ditempelkan, dan pesannya tidak terkirim", async () => {
    const before = (await readChat()).length;
    const attach = (code: string) => ({ calls: [send("Ini kuitansinya, Kak.", { receipt_for: code })] });
    const run = await afterPayment(attach("KTH-1015"), attach("KTH-1008"));
    expect(await resultsOf(run)).toEqual([{ tool: "send_customer_message", code: "NO_RECEIPT" }, { tool: "send_customer_message", code: "UNKNOWN_ORDER" }]);
    expect(await readChat()).toHaveLength(before);
  });

  it("alamat yang ditulis model sendiri tidak pernah terkirim", async () => {
    const run = await afterPayment({ calls: [send("Kuitansinya: http://localhost:3000/kuitansi/karangan")] });
    expect(await resultsOf(run)).toEqual([{ tool: "send_customer_message", code: "POLICY_DENIED" }]);
  });

  // Fajar: 85.000 + 2 x 22.000 + ongkir 12.000 = 141.000. Uangnya dicocokkan pemilik di rekeningnya sendiri.
  it("yang dipastikan pemilik menyebut itu, bukan penyedia pembayarannya", async () => {
    const run = await startRun("Aku sudah transfer, Kak.", "Fajar Nugroho");
    await work(run, script({ calls: [call("confirm_payment_manually", { order_code: "KTH-1014" })] }));
    await decide({ kind: "approve" });
    await work(run, script({ calls: [call("confirm_payment_manually", { order_code: "KTH-1014" })] }));
    const { lines } = await readPdf(await drawReceipt(await inStore(async (tx) => readReceipt(tx, await readOrderByCode(tx, "KTH-1014"), new Date()))));
    expect(lines).toEqual(expect.arrayContaining(["Fajar Nugroho", "Ke rekening, dipastikan pemilik toko", "Rp141.000"]));
    expect(lines[0]).toMatch(/^SIMULASI/); // Tokonya tetap toko demo.
  });
});
