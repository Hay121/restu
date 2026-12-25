import { asc, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import type { ToolResult } from "@/agent/tools/tool";
import { agentRuns, customers, orders, payments } from "@/db/schema";
import { settlePayment } from "@/agent/runtime/events";
import { paySimulatedBill } from "@/domain/payments/simulate";
import { mockPayments } from "@/integrations/payments/mock";
import { xenditPayments } from "@/integrations/payments/xendit";
import { addHours } from "@/lib/time";
import { call, freshStore, script, send, work } from "./agent-helpers";

const { inStore, say, startRun, readRun, resultsOf } = freshStore();
// Lanjutan pembayaran dikerjakan run peristiwa, yang diuji di peristiwa.test.ts.
const skipEvents = () => inStore((tx) => tx.update(agentRuns).set({ status: "completed" }).where(eq(agentRuns.status, "queued")));

const ordersOf = (name: string) =>
  inStore((tx) =>
    tx
      .select({ code: orders.code, status: orders.status, bill: payments.status })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(payments, eq(payments.orderId, orders.id))
      .where(eq(customers.displayName, name))
      .orderBy(asc(orders.code)),
  );

// Pelanggan menekan tombol bayar di halaman simulasi. meanwhile terjadi sebelum pembayarannya selesai disimpan.
const payWhile = <T>(code: string, meanwhile: () => Promise<T>) =>
  inStore(async (tx) => {
    const [bill] = await tx
      .select({ tenantId: payments.tenantId, orderId: payments.orderId, providerRef: payments.providerRef })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(eq(orders.code, code));
    if (!bill) throw new Error(`${code} tidak punya tagihan.`);
    await paySimulatedBill(tx, bill.providerRef);
    await settlePayment(tx, { ...bill, now: new Date() });
    return meanwhile();
  });
const pay = (code: string) => payWhile(code, async () => {});

// Satu pesan pelanggan yang dijawab agen dengan satu tool. whileThinking terjadi sebelum tool-nya dipanggil.
async function callTool(customer: string, name: string, args: object, whileThinking?: () => Promise<unknown>): Promise<ToolResult> {
  await skipEvents();
  const run = await startRun("Halo", customer);
  await work(run, script(async () => {
    await whileThinking?.();
    return { calls: [call(name, args)] };
  }));
  const result = (await readRun(run)).steps.find((step) => step.type === "tool_result");
  if (!result) throw new Error("Tool tidak dijalankan.");
  return result.payload;
}
const draftOf = (sku: string) => ({ items: [{ sku, qty: 1 }] });
const saveDraft = (customer: string, sku: string, whileThinking?: () => Promise<unknown>) =>
  callTool(customer, "upsert_draft_order", draftOf(sku), whileThinking);

it("pesanan lama yang dibuat di luar percakapan ini pun diganti, bukan ditambah", async () => {
  expect(await saveDraft("Fajar Nugroho", "KTH-HLM-200")).toMatchObject({ ok: true, data: { order_code: "KTH-1016", replaced_order: "KTH-1014" } });
  expect(await ordersOf("Fajar Nugroho")).toMatchObject([
    { code: "KTH-1014", status: "cancelled", bill: "expired" },
    { code: "KTH-1016", status: "draft", bill: null },
  ]);
});

// Lia sudah membayar, tetapi kabarnya belum sampai ke toko. Hanya penyedianya yang tahu.
it("tagihan yang menurut penyedianya sudah dibayar tidak dibatalkan", async () => {
  expect(await saveDraft("Lia Kusuma", "KTH-GYO-200")).toMatchObject({ ok: false, error: { code: "ALREADY_PAID", message: expect.stringContaining("KTH-1011") } });
  expect(await callTool("Lia Kusuma", "check_payment_status", { order_code: "KTH-1011" })).toMatchObject({ ok: true, data: { payment: "paid" } });
  expect(await saveDraft("Lia Kusuma", "KTH-GYO-200")).toMatchObject({ ok: true });
  expect((await ordersOf("Lia Kusuma")).map(({ status }) => status)).toEqual(["paid", "draft"]);
});

it("uang yang baru masuk disebut kabar baru satu kali saja", async () => {
  const check = () => callTool("Lia Kusuma", "check_payment_status", { order_code: "KTH-1011" });
  expect(await check()).toMatchObject({ ok: true, data: { payment: "paid", note: expect.stringMatching(/^Baru saja tercatat lunas\. .*beri tahu pelanggan/) } });
  const later = await check();
  expect(later).toMatchObject({ ok: true, data: { payment: "paid" } });
  expect(later).not.toHaveProperty("data.note");
});

it("tagihan di penyedia sungguhan tidak disebut simulasi", async () => {
  await inStore((tx) => tx.update(payments).set({ provider: "xendit" }).where(eq(payments.status, "pending")));
  vi.spyOn(xenditPayments, "getStatus").mockResolvedValue("pending");
  const result = await callTool("Fajar Nugroho", "check_payment_status", { order_code: "KTH-1014" });
  expect(result).toMatchObject({ ok: true, data: { payment: "pending" } });
  expect(result).not.toHaveProperty("data.simulated");
});

it("pelanggan yang mengaku sudah membayar bisa sekalian memesan lagi", async () => {
  const run = await startRun("Sudah kubayar ya, sekalian pesan gayo 1", "Lia Kusuma");
  await work(run, script(
    { calls: [call("check_payment_status", { order_code: "KTH-1011" })] },
    { calls: [call("upsert_draft_order", draftOf("KTH-GYO-200"))] },
    { calls: [send("Pembayarannya sudah masuk, dan gayonya kucatat.")] },
  ));
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "ok", "ok"]);
  expect((await ordersOf("Lia Kusuma")).map(({ status }) => status)).toEqual(["paid", "draft"]);
});

it("hasil cek pembayaran dari giliran yang sama belum dibaca model, jadi belum cukup", async () => {
  const run = await startRun("Sudah kubayar ya, sekalian pesan gayo 1", "Lia Kusuma");
  const draft = call("upsert_draft_order", draftOf("KTH-GYO-200"));
  await work(run, script(
    { calls: [call("check_payment_status", { order_code: "KTH-1011" }), draft] },
    { calls: [draft] },
    { calls: [send("Pembayarannya sudah masuk, dan gayonya kucatat.")] },
  ));
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "ALREADY_PAID", "ok", "ok"]);
});

it("pesanan yang dibayar selagi agen mengubahnya tidak ditagih untuk kedua kalinya", async () => {
  expect(await saveDraft("Fajar Nugroho", "KTH-HLM-200", () => pay("KTH-1014"))).toMatchObject({ ok: false, error: { code: "ALREADY_PAID" } });
  expect(await ordersOf("Fajar Nugroho")).toMatchObject([{ code: "KTH-1014", status: "paid" }]);
});

it("tagihan yang baru dibuat di run ini lalu langsung dibayar juga tidak ditagih lagi", async () => {
  const run = await startRun("Halimun 1, dikirim ke Bandung", "Yoga Pratama");
  const items = [{ sku: "KTH-HLM-200", qty: 1 }];
  const destination = { recipient: "Yoga", street: "Jl. Contoh No. 3", city: "Bandung", postal_code: "40132" };
  await work(run, script(
    { calls: [call("check_shipping_rates", { items, postal_code: "40132" })] },
    async () => {
      const { steps } = await readRun(run);
      const rates = steps.find((step) => step.type === "tool_result")?.payload as { data: { options: { quote_id: string }[] } };
      return { calls: [call("upsert_draft_order", { items, destination, shipping_quote_id: rates.data.options[0]?.quote_id })] };
    },
    { calls: [call("create_payment_link", { order_code: "KTH-1016" })] },
    async () => {
      await pay("KTH-1016");
      return { calls: [call("upsert_draft_order", draftOf("KTH-GYO-200"))] };
    },
    { calls: [send("Pembayarannya sudah masuk, Kak.")] },
  ));
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "ok", "ok", "ALREADY_PAID", "ok"]);
  expect((await ordersOf("Yoga Pratama")).map(({ code, status }) => `${code} ${status}`)).toEqual(["KTH-1016 paid"]);
});

it("pembayaran yang masih disimpan saat run dimulai juga ketahuan", async () => {
  await say("Halo", "Bu Ratna");
  const run = await payWhile("KTH-1012", () => startRun("Tambah gayo 1 ya", "Bu Ratna"));
  await work(run, script({ calls: [call("upsert_draft_order", draftOf("KTH-GYO-200"))] }, { calls: [send("Sebentar ya, Kak.")] }));
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ALREADY_PAID", "ok"]);
});

it("pesanan yang sudah lunas sebelum run dimulai disebut di hasilnya, supaya barangnya tidak ditagih lagi", async () => {
  await pay("KTH-1012");
  expect(await saveDraft("Bu Ratna", "KTH-GYO-200")).toMatchObject({
    ok: true,
    data: { order_code: "KTH-1016", note: expect.stringMatching(/^KTH-1012 sudah dibayar .*jangan masukkan lagi barang yang sudah dibayar di sana/) },
  });
  expect(await saveDraft("Yoga Pratama", "KTH-GYO-200")).not.toHaveProperty("data.note"); // Belum punya pesanan lain.
});

it("sesudah itu agen harus mengecek pesanan yang baru dibayar, bukan pesanan lain, sebelum membuat pesanan tambahan", async () => {
  const run = await startRun("Tambah gayo 1 ya", "Bu Ratna");
  const draft = { calls: [call("upsert_draft_order", draftOf("KTH-GYO-200"))] };
  await work(run, script(
    { calls: [call("check_payment_status", { order_code: "KTH-1012" })] }, // Masih belum dibayar.
    async () => {
      await pay("KTH-1012");
      return draft;
    },
    { calls: [call("check_payment_status", { order_code: "KTH-1004" })] }, // Pesanan bulan lalu, juga lunas.
    draft,
    { calls: [call("check_payment_status", { order_code: "KTH-1012" })] },
    draft,
    { calls: [send("Gayonya kucatat sebagai pesanan baru, Kak.")] },
  ));
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "ALREADY_PAID", "ok", "ALREADY_PAID", "ok", "ok", "ok"]);
  expect((await ordersOf("Bu Ratna")).map(({ code, status }) => `${code} ${status}`)).toEqual(["KTH-1004 delivered", "KTH-1012 paid", "KTH-1016 draft"]);
});

it("pembayaran yang masuk tepat sesudah penyedianya ditanya juga tidak ditimpa", async () => {
  const status = vi.spyOn(mockPayments, "getStatus").mockImplementationOnce(async () => {
    await pay("KTH-1014");
    return "pending";
  });
  expect(await saveDraft("Fajar Nugroho", "KTH-HLM-200")).toMatchObject({ ok: false, error: { code: "ORDER_CHANGED" } });
  expect(status).toHaveBeenCalledTimes(1);
  expect(await ordersOf("Fajar Nugroho")).toMatchObject([{ code: "KTH-1014", status: "paid" }]);
});

it("draf yang sudah dibatalkan disebut batal, bukan belum ditagih", async () => {
  await saveDraft("Sari Wulandari", "KTH-HLM-200");
  await inStore((tx) => tx.update(orders).set({ expiresAt: addHours(new Date(), -1) }).where(eq(orders.code, "KTH-1016"))); // Dibatalkan saat run berikutnya dimulai.
  const order_code = "KTH-1016";
  expect(await callTool("Sari Wulandari", "check_payment_status", { order_code })).toMatchObject({
    ok: true,
    data: { payment: "cancelled", note: expect.stringContaining("simpan draf baru") },
  });
  expect(await callTool("Sari Wulandari", "create_payment_link", { order_code })).toMatchObject({
    ok: false,
    error: { code: "POLICY_DENIED", message: expect.stringContaining("simpan draf baru") },
  });
});

it("draf yang belum lengkap ditolak beserta langkah berikutnya", async () => {
  await saveDraft("Sari Wulandari", "KTH-HLM-200");
  expect(await callTool("Sari Wulandari", "create_payment_link", { order_code: "KTH-1016" })).toMatchObject({
    ok: false,
    error: { code: "POLICY_DENIED", message: expect.stringContaining("Lengkapi drafnya") },
  });
});

it("paket yang tidak bisa dikirim disebut sebabnya: barangnya, beratnya, atau tujuannya", async () => {
  const rates = (sku: string, qty: number, postal_code: string) =>
    callTool("Mbak Intan", "check_shipping_rates", { items: [{ sku, qty }], postal_code });
  expect(await rates("KTH-CBR-1L", 1, "60281")).toMatchObject({
    ok: false,
    error: { code: "NOT_DELIVERABLE", message: "Cold Brew 1 liter hanya bisa dikirim dengan layanan instan ke kode pos berawalan 16." },
  });
  expect(await rates("KTH-CBR-1L", 4, "16122")).toMatchObject({ ok: true });
  expect(await rates("KTH-CBR-1L", 5, "16122")).toMatchObject({
    ok: false,
    error: { code: "NOT_DELIVERABLE", message: "Tidak ada kurir untuk paket 5500 gram ini ke kode pos 16122. Layanan yang ada tidak cocok untuk salah satu barangnya. Kalau paketnya berat, coba jumlah yang lebih sedikit." },
  });
  expect(await rates("KTH-HLM-200", 1, "00110")).toMatchObject({
    ok: false,
    error: { code: "NOT_DELIVERABLE", message: "Tidak ada kurir untuk paket 230 gram ini ke kode pos 00110." },
  });
});
