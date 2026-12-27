import { asc, desc, eq, isNotNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import type { RunRef } from "@/agent/runtime/history";
import { listConversations } from "@/agent/runtime/conversations";
import { release, retry, takeOver } from "@/agent/runtime/control";
import { queueEvent } from "@/agent/runtime/events";
import { receiveEvent } from "@/agent/runtime/inbox";
import { agentRuns, auditLog, customers, messages, orderItems, orders, payments, products, shipments, shippingQuotes } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { createBill } from "@/domain/payments/bill";
import { recordRefund } from "@/domain/payments/refund";
import { planShipment } from "@/domain/shipping/shipment";
import { moveSimulatedParcel } from "@/domain/shipping/simulate";
import { ProviderError } from "@/integrations/errors";
import { biteshipShipping } from "@/integrations/shipping/biteship";
import { mockShipping } from "@/integrations/shipping/mock";
import { env } from "@/lib/env";
import { addHours } from "@/lib/time";
import { call, freshStore, readOrderByCode, saveDraft, script, send, work } from "./agent-helpers";

// Skenario 3: pesanan yang lunas dikirim, dan pelanggan menerima nomor resinya.
const { inStore, storeId, say, startRun, tryToStart, readRun, resultsOf, readChat, readApprovals, setMandate, decide, pay } = freshStore();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

const SARI = "Sari Wulandari", CODE = "KTH-1016";
const book = () => ({ calls: [call("book_courier", { order_code: CODE })] });
const tell = () => ({ calls: [send("Pembayarannya sudah kami terima, Kak. Paketnya sedang disiapkan.", { tracking_for: CODE })] });
const broken: LlmClient = { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) };

const readOrder = (code = CODE) => inStore((tx) => readOrderByCode(tx, code));
const parcels = () => inStore(async (tx) => tx.select().from(shipments).where(eq(shipments.orderId, (await readOrderByCode(tx, CODE)).id)).orderBy(asc(shipments.createdAt)));
const lastText = async () => (await readChat()).at(-1);
const actions = async () => (await inStore((tx) => tx.select({ action: auditLog.action }).from(auditLog).orderBy(desc(auditLog.createdAt)))).map(({ action }) => action);
const setOrder = (change: Partial<typeof orders.$inferInsert>) => inStore((tx) => tx.update(orders).set(change).where(eq(orders.code, CODE)));
const plan = async (code: string) => inStore(async (tx) => planShipment(tx, await readOrderByCode(tx, code), new Date()));
const priceIs = (costIdr: number) => vi.spyOn(mockShipping, "getRates").mockResolvedValue([{ courier: "simulasi", service: "reguler", costIdr, eta: "2-4 hari" }]);

// KTH-1016 milik Sari: 1 Halimun ke Surabaya, ongkir Rp22.000, total Rp107.000.
let conversationId = "";
async function orderAndPay(beforePaying = () => {}) {
  conversationId = (await say("Halimun satu ya, kirim ke Surabaya", SARI)).conversationId;
  await inStore((tx) => tx.update(messages).set({ answeredAt: new Date() }));
  const order = await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: SARI }));
  const providerRef = `uji-${order.id}`;
  await inStore((tx) =>
    createBill(tx, { tenantId: storeId(), orderId: order.id, amountIdr: order.totalIdr, expiresAt: addHours(new Date(), 96), provider: "mock", providerRef, url: "/bayar/uji" }),
  );
  beforePaying();
  expect(await pay(providerRef)).toEqual([conversationId]);
}
const start = async () => {
  const run = await tryToStart(conversationId);
  if (!run) throw new Error("Run tidak dibuat.");
  return run;
};
// Agen yang diminta mengurus KTH-1016 yang baru lunas.
async function ship(llm: LlmClient = script(book(), tell())) {
  await orderAndPay();
  const run = await start();
  await work(run, llm);
  return run;
}
const situation = async () => (await inStore((tx) => listConversations(tx))).find(({ id }) => id === conversationId);
const outputOf = async (run: RunRef, tool: string) => {
  const step = (await readRun(run)).steps.findLast((one) => one.type === "tool_result" && one.toolName === tool);
  return step?.type === "tool_result" ? step.payload : undefined;
};

describe("rencana pengiriman", () => {
  it("pesanan yang belum lunas tidak punya rencana (INV-04)", async () => {
    expect(await plan("KTH-1014")).toMatchObject({ problem: { ruleId: "INV-04", reason: expect.stringContaining("belum lunas") } });
  });

  it("pesanan yang lunas: barang, berat, asal, dan tujuannya dari basis data", async () => {
    const found = await plan("KTH-1015");
    if ("problem" in found) throw new Error(found.problem.reason);
    const [coldBrew] = await inStore((tx) => tx.select().from(products).where(eq(products.sku, "KTH-CBR-1L")));
    expect(found).toMatchObject({
      goods: [{ name: "Cold Brew 1 liter", qty: 2, valueIdr: 65_000, weightGram: coldBrew?.weightGram }],
      parcel: { originPostal: "16122", valueIdr: 130_000, weightGram: 2 * (coldBrew?.weightGram ?? 0) },
      from: { name: "Kopi Tepi Hujan", phone: "0812-0000-0100", postalCode: "16122" },
      to: { name: "Mbak Intan" },
      cancelledTimes: 0,
      hasLeftStore: false,
      isStoppedByStore: false,
      quotedIdr: null, // Pesanan contoh tidak menyimpan kutipan ongkirnya.
    });
  });

  // Satu dari dua cold brew di KTH-1015.
  const refundOne = () =>
    inStore(async (tx) => {
      const [payment] = await tx.select().from(payments).where(eq(payments.orderId, (await readOrderByCode(tx, "KTH-1015")).id));
      const [line] = await tx.select().from(products).where(eq(products.sku, "KTH-CBR-1L"));
      const goods = [{ sku: "KTH-CBR-1L", name: "Cold Brew 1 liter", qty: 1, productId: line?.id ?? "", unitPriceIdr: 65_000, note: null }];
      await recordRefund(tx, { paymentId: payment?.id ?? "", amountIdr: 65_000, isWhole: false, reason: "Tes", providerRef: "r", status: "succeeded", approvalId: null, goods: goods as never });
    });

  it("barang yang dananya sudah kembali tidak ikut dikirim", async () => {
    await refundOne();
    expect(await plan("KTH-1015")).toMatchObject({ goods: [{ qty: 1 }], parcel: { valueIdr: 65_000 } });
  });

  it("refund satu barang hanya mengurangi satu, walau barangnya tertulis di dua baris", async () => {
    await inStore(async (tx) => {
      const [line] = await tx.select().from(orderItems).where(eq(orderItems.orderId, (await readOrderByCode(tx, "KTH-1015")).id));
      if (line) await tx.insert(orderItems).values({ ...line, id: undefined, note: "untuk kado" });
    });
    await refundOne();
    const found = await plan("KTH-1015");
    expect("goods" in found && found.goods.map(({ qty }) => qty).toSorted()).toEqual([1, 2]);
  });

  it("yang uangnya masuk sesudah pesanannya dibatalkan tidak dikirim", async () => {
    await orderAndPay();
    await setOrder({ status: "cancelled" });
    expect(await plan(CODE)).toMatchObject({ problem: { ruleId: "MND-SHIP", reason: expect.stringContaining("sudah dibatalkan") } });
  });

  it("kutipan ongkir hanya berlaku untuk paket yang persis sama", async () => {
    await orderAndPay();
    expect(await plan(CODE)).toMatchObject({ quotedIdr: 22_000 });
    await inStore(async (tx) => tx.update(orderItems).set({ qty: 2 }).where(eq(orderItems.orderId, (await readOrderByCode(tx, CODE)).id)));
    expect(await plan(CODE)).toMatchObject({ quotedIdr: null });
  });

  it("yang kurirnya sudah dipesan diarahkan ke langkah berikutnya", async () => {
    await ship();
    expect(await plan(CODE)).toMatchObject({ problem: { ruleId: "MND-SHIP", reason: expect.stringContaining(`tracking_for diisi ${CODE}`) } });
  });
});

describe("book_courier", () => {
  it("memesan layanan yang dulu dipilih, lalu pelanggan menerima nomor resinya", async () => {
    const bookAt = vi.spyOn(mockShipping, "book");
    const run = await ship();
    const { id } = await readOrder();
    expect(bookAt.mock.calls).toEqual([
      [
        {
          orderCode: CODE, courier: "simulasi", service: "reguler", idemKey: `${id}:1`,
          from: expect.objectContaining({ name: "Kopi Tepi Hujan", postalCode: "16122" }),
          to: { name: SARI, phone: expect.any(String), address: "Jl. Contoh No. 21, Surabaya", postalCode: "60281" },
          items: [{ name: expect.stringContaining("Halimun"), qty: 1, weightGram: expect.any(Number), valueIdr: 85_000 }],
        },
      ],
    ]);
    const [parcel] = await parcels();
    expect(parcel).toMatchObject({ provider: "mock", courier: "simulasi", service: "reguler", costIdr: 22_000, status: "booked", waybill: expect.stringMatching(/^SIM-\d{8}$/), announcedAt: expect.any(Date) });
    expect(await readOrder()).toMatchObject({ status: "processing" });
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: true, data: { simulated: true, order_code: CODE, cost_idr: 22_000, waybill: parcel?.waybill } });
    expect(await lastText()).toMatchObject({ sender: "agent", body: `Pembayarannya sudah kami terima, Kak. Paketnya sedang disiapkan.\n\nDikirim dengan kurir reguler (simulasi). Nomor resi: ${parcel?.waybill}` });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "Selesai." });
    expect(await readApprovals()).toEqual([]);
    expect(await actions()).toContain("order.courier_booked");
  });

  it("pesanan yang belum lunas ditolak, walau modelnya memaksa (INV-04)", async () => {
    const bookAt = vi.spyOn(mockShipping, "book");
    await orderAndPay();
    const run = await start();
    await inStore(async (tx) => tx.update(payments).set({ status: "pending", paidAt: null }).where(eq(payments.orderId, (await readOrderByCode(tx, CODE)).id)));
    await work(run, script(book(), { calls: [send("Kucek dulu ya, Kak.")] }));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: false, error: { code: "POLICY_DENIED" } });
    expect((await readRun(run)).steps.find((step) => step.type === "policy")?.payload).toMatchObject({ kind: "DENY", ruleId: "INV-04" });
    expect(bookAt).not.toHaveBeenCalled();
    expect(await parcels()).toEqual([]);
  });

  it("dipanggil dua kali: kurir kedua tidak dipesan", async () => {
    const bookAt = vi.spyOn(mockShipping, "book");
    const run = await ship(script(book(), book(), tell()));
    expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "POLICY_DENIED", "ok"]);
    expect(bookAt).toHaveBeenCalledTimes(1);
    expect(await parcels()).toHaveLength(1);
  });

  it("tidak tersedia saat membalas pelanggan, dan ongkirnya pun tidak ditanyakan ke kurir", async () => {
    const askPrice = vi.spyOn(mockShipping, "getRates");
    const run = await startRun("Kirim sekarang ya", "Mbak Intan");
    await work(run, script({ calls: [call("book_courier", { order_code: "KTH-1015" })] }, { calls: [send("Siap, Kak.")] }));
    expect((await resultsOf(run))[0]).toEqual({ tool: "book_courier", code: "POLICY_DENIED" });
    expect(askPrice).not.toHaveBeenCalled();
    expect((await readOrder("KTH-1015")).status).toBe("paid");
  });

  it("bila pesanannya berubah selagi kurirnya dipesan, kurirnya tetap dicatat dan agennya diberi tahu", async () => {
    vi.spyOn(mockShipping, "book").mockImplementation(async () => {
      await inStore((tx) => tx.update(orders).set({ status: "refunded" }).where(eq(orders.code, CODE)));
      return { providerRef: "mock-telanjur", waybill: "SIM-00000001" };
    });
    const run = await ship(script(book(), { calls: [send("Kucek dulu ya, Kak.")] }));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: true, data: { note: expect.stringContaining("ask_owner") } });
    expect(await parcels()).toMatchObject([{ providerRef: "mock-telanjur", status: "booked" }]);
    expect(await readOrder()).toMatchObject({ status: "refunded" });
  });
});

describe("ongkir yang berubah sejak pelanggan membayar", () => {
  // Kutipan ongkirnya hanya berlaku sehari, sedangkan pelanggan ini baru membayar 30 jam kemudian.
  const shipLate = async (llm = script(book(), tell())) => {
    await orderAndPay(() => vi.useFakeTimers({ now: addHours(new Date(), 30), toFake: ["Date"] }));
    const run = await start();
    await work(run, llm);
    return { run, llm };
  };
  beforeEach(() => () => void vi.useRealTimers());

  it("harganya ditanyakan lagi, dan kenaikan dalam toleransi tetap otomatis", async () => {
    const ask = priceIs(27_000);
    await shipLate();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await parcels()).toMatchObject([{ costIdr: 27_000, status: "booked" }]);
    expect(await readApprovals()).toEqual([]);
  });

  it("di atas toleransi menunggu pemilik, dan kartunya menyebut kenaikannya", async () => {
    const bookAt = vi.spyOn(mockShipping, "book");
    priceIs(27_001);
    const { run, llm } = await shipLate();
    expect((await readRun(run)).status).toBe("waiting_approval");
    expect(bookAt).not.toHaveBeenCalled();
    expect(await readApprovals()).toMatchObject([
      {
        ruleId: "MND-SHIP",
        card: {
          title: `Pesan kurir untuk pesanan ${CODE}`,
          impact: [
            { label: "Barang", after: expect.stringContaining("1 Kopi Arabika Halimun") },
            { label: expect.any(String), after: expect.stringContaining("Surabaya 60281") },
            { label: "Kurir", after: "reguler (simulasi)" },
            { label: "Ongkir", before: "Rp22.000", after: "Rp27.001" },
          ],
          quote: null,
          form: null,
        },
      },
    ]);
    expect(await lastText()).toMatchObject({ sender: "system", body: `Pembayaran untuk ${CODE} sudah kami terima, Kak. Pesanannya sedang disiapkan.` });

    await decide({ kind: "approve" }, new Date());
    await work(run, llm);
    expect(await parcels()).toMatchObject([{ costIdr: 27_001, status: "booked", announcedAt: expect.any(Date) }]);
    expect(await readRun(run)).toMatchObject({ status: "completed" });
  });

  it("naik lagi sesudah disetujui: tidak dipesan dengan harga yang belum dibaca pemilik", async () => {
    const bookAt = vi.spyOn(mockShipping, "book");
    priceIs(30_000);
    const { run } = await shipLate();
    await decide({ kind: "approve" }, new Date());
    priceIs(45_000);
    await work(run, script(book(), { calls: [send("Kucek dulu ya, Kak.")] }));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: false, error: { code: "STALE" } });
    expect(bookAt).not.toHaveBeenCalled();
  });

  it("layanan yang sudah tidak ada dilaporkan, bukan diganti diam-diam", async () => {
    vi.spyOn(mockShipping, "getRates").mockResolvedValue([{ courier: "simulasi", service: "instan", costIdr: 18_000, eta: "hari ini" }]);
    const { run } = await shipLate(script(book(), { calls: [send("Kucek dulu ya, Kak.")] }));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: false, error: { code: "SERVICE_GONE", message: expect.stringContaining("ask_owner") } });
    expect(await parcels()).toEqual([]);
  });

  it("pemilik bisa mematikan pemesanan otomatis", async () => {
    await setMandate({ shipping: { ...DEFAULT_MANDATE.shipping, auto_book_when_paid: false } });
    const run = await ship();
    expect((await readRun(run)).status).toBe("waiting_approval");
    await decide({ kind: "reject", note: "Kuantar sendiri" });
    await work(run, script(book(), { calls: [send("Pengirimannya sedang diatur pemilik toko, Kak.")] }));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: false, error: { code: "REJECTED_BY_OWNER" } });
    expect(await parcels()).toEqual([]);
  });
});

// Hanya run peristiwa yang bisa memesan kurir. Tanpa "Coba lagi", pesanan lunas ini tidak bisa dikirim lewat jalan mana pun.
describe("agennya selesai, tetapi kurirnya belum dipesan", () => {
  it("tetap tampak belum selesai, dan Coba lagi memesan kurirnya", async () => {
    const run = await ship(script({ calls: [send("Pembayarannya sudah kami terima, Kak.")] }));
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    expect(await situation()).toMatchObject({ activity: "stuck", stuckRunId: run.runId, isAbandoned: false });

    await retry({ tenantId: storeId(), conversationId });
    expect(await situation()).toMatchObject({ activity: "working" });
    await work(await start(), script(book(), tell()));
    expect(await parcels()).toMatchObject([{ status: "booked" }]);
    expect(await situation()).toMatchObject({ activity: "idle", stuckRunId: null });
  });

  it("begitu dananya dikembalikan, tidak ada lagi yang perlu diurus", async () => {
    await ship(script({ calls: [send("Pembayarannya sudah kami terima, Kak.")] }));
    await setOrder({ status: "refunded" });
    expect(await situation()).toMatchObject({ activity: "idle" });
  });
});

describe("kurir asli yang jawabannya hilang", () => {
  const lost = (kind: "uncertain" | "unavailable") => new ProviderError("biteship", kind, "UJI");
  beforeEach(() => {
    const config = env();
    config.ALLOW_SIM_FALLBACK = true;
    return () => void (config.ALLOW_SIM_FALLBACK = false);
  });
  // Pesanan yang sama, tetapi layanannya dulu ditawarkan Biteship.
  const orderFromBiteship = async (beforePaying?: () => void) => {
    await orderAndPay(beforePaying);
    const { shipping } = await readOrder();
    if (!shipping) throw new Error("Pesanannya tanpa alamat.");
    await setOrder({ shipping: { ...shipping, courier: "jne", service: "reg" } });
    return start();
  };
  const twice = () => script(book(), book(), { calls: [send("Kucek dulu ya, Kak.")] });

  it("tidak pernah diganti simulasi di percobaan berikutnya: yang asli mungkin sudah berangkat", async () => {
    const simulated = vi.spyOn(mockShipping, "book");
    const real = vi.spyOn(biteshipShipping, "book").mockRejectedValueOnce(lost("uncertain")).mockRejectedValue(lost("unavailable"));
    const run = await orderFromBiteship();
    await work(run, twice());
    expect((await resultsOf(run)).slice(0, 2).map(({ code }) => code)).toEqual(["PROVIDER_UNCERTAIN", "PROVIDER_UNAVAILABLE"]);
    expect(real).toHaveBeenCalledTimes(2);
    expect(simulated).not.toHaveBeenCalled();
    expect(await parcels()).toEqual([]);
  });

  it("dicoba lagi di penyedia yang sama dengan kunci yang sama", async () => {
    const real = vi.spyOn(biteshipShipping, "book").mockRejectedValueOnce(lost("uncertain")).mockResolvedValue({ providerRef: `bts-${storeId()}`, waybill: "JX-0011" });
    await work(await orderFromBiteship(), twice());
    expect(await parcels()).toMatchObject([{ provider: "biteship", providerRef: `bts-${storeId()}`, status: "booked" }]);
    const { id } = await readOrder();
    expect(real.mock.calls.map(([{ idemKey }]) => idemKey)).toEqual([`${id}:1`, `${id}:1`]);
  });

  it("tarif yang perlu ditanyakan lagi pun tidak dipindahkan ke simulasi", async () => {
    const simulated = vi.spyOn(mockShipping, "book");
    vi.spyOn(biteshipShipping, "book").mockRejectedValueOnce(lost("uncertain"));
    const ask = vi.spyOn(biteshipShipping, "getRates").mockResolvedValueOnce([{ courier: "jne", service: "reg", costIdr: 22_000, eta: "2-4 hari" }]).mockRejectedValue(lost("unavailable"));
    onTestFinished(() => void vi.useRealTimers());
    const run = await orderFromBiteship(() => vi.useFakeTimers({ now: addHours(new Date(), 30), toFake: ["Date"] }));
    await work(run, twice());
    expect(ask).toHaveBeenCalledTimes(2);
    expect((await resultsOf(run)).slice(0, 2).map(({ code }) => code)).toEqual(["PROVIDER_UNCERTAIN", "PROVIDER_UNAVAILABLE"]);
    expect(simulated).not.toHaveBeenCalled();
  });

  it("yang sejak awal pasti belum dikerjakan tetap boleh diganti simulasi berlabel", async () => {
    vi.spyOn(biteshipShipping, "book").mockRejectedValue(lost("unavailable"));
    const run = await orderFromBiteship();
    await work(run, script(book(), tell()));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: true, data: { simulated: true } });
    expect(await parcels()).toMatchObject([{ provider: "mock", status: "booked" }]);
  });
});

describe("kabar untuk pelanggan", () => {
  it("nomor resi untuk pesanan yang kurirnya belum dipesan ditolak", async () => {
    const run = await ship(script(tell(), { calls: [send("Pembayarannya sudah kami terima, Kak.")] }));
    expect(await outputOf(run, "send_customer_message")).toMatchObject({ ok: true });
    expect((await resultsOf(run))[0]).toEqual({ tool: "send_customer_message", code: "NOT_SHIPPED" });
  });

  it("pelanggan yang bertanya mendapat nomor resi pesanannya sendiri, bukan milik orang lain (INV-06)", async () => {
    await ship();
    const [parcel] = await parcels();
    const ask = async (name: string) => {
      const run = await startRun("Resinya berapa ya?", name);
      await work(run, script({ calls: [send("Ini ya, Kak.", { tracking_for: CODE })] }));
      return { run, text: (await lastText())?.body };
    };
    expect((await ask(SARI)).text).toContain(`Nomor resi: ${parcel?.waybill}`);
    const other = await ask("Mbak Intan");
    expect(other.text).not.toContain("Nomor resi");
    expect((await resultsOf(other.run))[0]).toMatchObject({ code: "UNKNOWN_ORDER" });
  });

  it("agen yang lupa menyebut resinya: sistem yang menyampaikannya saat ia selesai", async () => {
    const run = await ship(script(book(), { calls: [send("Pembayarannya sudah kami terima, Kak.")] }));
    const [parcel] = await parcels();
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    expect(await lastText()).toMatchObject({ sender: "system", body: `Pembayaran untuk ${CODE} sudah kami terima, Kak. Dikirim dengan kurir reguler (simulasi). Nomor resi: ${parcel?.waybill}` });
    expect(parcel?.announcedAt).toBeInstanceOf(Date);
  });

  it("AI yang mati sesudah kurirnya dipesan tidak membuat pelanggan kehilangan nomor resinya", async () => {
    let turn = 0;
    const once = script(book());
    const run = await ship({ generate: (request) => ((turn += 1) === 1 ? once.generate(request) : broken.generate(request)) });
    expect(await readRun(run)).toMatchObject({ status: "failed" });
    expect((await lastText())?.body).toContain("Nomor resi: SIM-");
    expect((await parcels())[0]?.announcedAt).toBeInstanceOf(Date);
    // Barangnya diurus dan pelanggannya tahu, jadi tidak ada yang tertinggal untuk pemilik.
    expect(await situation()).toMatchObject({ activity: "idle" });
  });

  it("yang belum sempat dikabarkan tetap tampak belum selesai", async () => {
    await setMandate({ autonomy_level: "pantau", actions: undefined });
    await ship(script(book()));
    expect(await readApprovals()).toMatchObject([{ toolName: "book_courier" }]);
    await decide({ kind: "approve" });
    await work(await start(), script(book(), tell()));
    expect(await parcels()).toMatchObject([{ status: "booked", announcedAt: null }]);
    await withdrawApprovals(storeId(), addHours(new Date(), 2));
    expect(await situation()).toMatchObject({ activity: "stuck" });
  });

  it("pesan yang sudah menyebut resinya cukup untuk menutup run tanpa ringkasan", async () => {
    let turn = 0;
    const story = script(book(), tell());
    const run = await ship({ generate: (request) => ((turn += 1) <= 2 ? story.generate(request) : broken.generate(request)) });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringContaining("Pelanggan sudah dikabari") });
  });
});

describe("kabar dari kurir", () => {
  const hear = async (step: "in_transit" | "delivered" | "cancelled", id: string = step) => {
    const providerRef = await inStore((tx) => moveSimulatedParcel(tx, { orderCode: CODE, step }));
    return receiveEvent(storeId(), { provider: "mock", eventId: `${id}:${providerRef}`, kind: "shipment", providerRef: providerRef ?? "" });
  };
  const claim = (raw: object) => inStore(async (tx) => tx.update(shipments).set({ raw: raw as Record<string, unknown> }).where(eq(shipments.orderId, (await readOrderByCode(tx, CODE)).id)));
  const ask = async (id: string) => {
    const [parcel] = await parcels();
    return receiveEvent(storeId(), { provider: "mock", eventId: `${id}:${parcel?.providerRef}`, kind: "shipment", providerRef: parcel?.providerRef ?? "" });
  };
  const runs = () => inStore((tx) => tx.$count(agentRuns));

  it("dibawa lalu sampai: pesanannya maju dan pelanggan dikabari, tanpa AI", async () => {
    await ship();
    expect(await hear("in_transit")).toEqual([]);
    const [parcel] = await parcels();
    expect(await readOrder()).toMatchObject({ status: "shipped" });
    expect(parcel).toMatchObject({ status: "in_transit", tracking: [expect.objectContaining({ status: "in_transit", note: "Sedang diantar kurir" })] });
    expect(await lastText()).toMatchObject({ sender: "system", runId: null, body: `Paket ${CODE} sudah dibawa kurir, Kak. Nomor resi: ${parcel?.waybill}` });
    await hear("delivered");
    expect(await readOrder()).toMatchObject({ status: "delivered" });
    expect((await lastText())?.body).toBe(`Paket ${CODE} sudah sampai, Kak. Terima kasih sudah belanja di sini!`);
    expect(await runs()).toBe(1);
    expect((await actions()).slice(0, 4)).toEqual(expect.arrayContaining(["order.shipped", "order.delivered"]));
  });

  it("kabar yang terlambat tidak memundurkan kirimannya, dan tidak dikirim dua kali", async () => {
    await ship();
    await hear("in_transit");
    await hear("delivered");
    const before = (await readChat()).length;
    await claim({ mock_status: "in_transit" });
    await ask("telat");
    await claim({ mock_status: "delivered" });
    await ask("ulang");
    expect(await readOrder()).toMatchObject({ status: "delivered" });
    expect(await parcels()).toMatchObject([{ status: "delivered", tracking: [expect.anything(), expect.anything()] }]);
    expect(await readChat()).toHaveLength(before);
  });

  // Biteship punya beberapa keadaan untuk satu status toko, misalnya paket yang ditahan di jalan.
  it("keterangan baru di status yang sama disimpan untuk pemilik sekali saja, dan pelanggan tidak dikabari", async () => {
    await ship();
    await hear("in_transit");
    const before = (await readChat()).length;
    vi.spyOn(mockShipping, "getStatus").mockResolvedValue({ status: "in_transit", waybill: null, note: "Paket sedang ditahan" });
    await ask("ditahan");
    await ask("ditahan-lagi");
    expect((await parcels())[0]?.tracking.map(({ status, note }) => [status, note])).toEqual([["in_transit", "Sedang diantar kurir"], ["in_transit", "Paket sedang ditahan"]]);
    const told = await inStore((tx) => tx.select({ summary: auditLog.summary }).from(auditLog).where(eq(auditLog.action, "order.courier_note")));
    expect(told).toEqual([{ summary: `Kabar kurir ${CODE}: Paket sedang ditahan` }]);
    expect(await readChat()).toHaveLength(before);
    expect(await readOrder()).toMatchObject({ status: "shipped" });
  });

  it("yang sudah sampai tidak bisa batal, dan yang sudah batal tidak hidup lagi", async () => {
    await ship();
    await hear("in_transit");
    await hear("delivered");
    await claim({ mock_status: "cancelled" });
    expect(await ask("batal")).toEqual([]);
    expect(await parcels()).toMatchObject([{ status: "delivered" }]);

    await inStore((tx) => tx.update(shipments).set({ status: "cancelled" }));
    await setOrder({ status: "paid" });
    await claim({ mock_status: "in_transit" });
    expect(await ask("hidup")).toEqual([]);
    expect(await parcels()).toMatchObject([{ status: "cancelled" }]);
    expect(await readOrder()).toMatchObject({ status: "paid" });
  });

  it("resinya dianggap sudah dikabarkan hanya bila pesannya memang terkirim", async () => {
    await ship();
    await inStore((tx) => tx.update(shipments).set({ announcedAt: null }));
    await takeOver({ tenantId: storeId(), conversationId });
    await hear("in_transit");
    expect(await parcels()).toMatchObject([{ status: "in_transit", announcedAt: null }]);
    await release({ tenantId: storeId(), conversationId });
    await hear("delivered");
    expect(await parcels()).toMatchObject([{ status: "delivered", announcedAt: expect.any(Date) }]);
  });

  it("langsung sampai tanpa kabar dijemput: tetap tercatat sampai", async () => {
    await ship();
    await claim({ mock_status: "delivered" });
    await ask("lompat");
    expect(await readOrder()).toMatchObject({ status: "delivered" });
  });

  it("nomor resi yang baru terbit menyusul disampaikan", async () => {
    vi.spyOn(mockShipping, "book").mockResolvedValue({ providerRef: "mock-tanpa-resi", waybill: null });
    await ship();
    expect((await lastText())?.body).toContain("Dikirim dengan kurir reguler (simulasi). Nomor resinya menyusul.");
    vi.spyOn(mockShipping, "getStatus").mockResolvedValue({ status: "booked", waybill: "JX-0011", note: "Menunggu dijemput" });
    await ask("resi");
    expect(await parcels()).toMatchObject([{ status: "booked", waybill: "JX-0011", tracking: [{ status: "booked", note: "Menunggu dijemput" }] }]);
    expect((await lastText())?.body).toBe(`Nomor resi untuk ${CODE} sudah ada, Kak. Dikirim dengan kurir reguler (simulasi). Nomor resi: JX-0011`);
    expect(await readOrder()).toMatchObject({ status: "processing" });
  });

  // Kurir reguler biasanya lebih dari sehari, dan selama itu pelanggan jarang menulis.
  it("paket yang sampai berhari-hari kemudian tetap dikabarkan, kecuali pelanggannya diblokir", async () => {
    await ship();
    const longAgo = addHours(new Date(), -72);
    await inStore(async (tx) => {
      await tx.update(messages).set({ createdAt: longAgo });
      await tx.update(payments).set({ paidAt: longAgo }).where(isNotNull(payments.paidAt));
    });
    await hear("in_transit");
    expect((await lastText())?.body).toContain(`Paket ${CODE} sudah dibawa kurir, Kak.`);
    await inStore((tx) => tx.update(customers).set({ isBlocked: true }).where(eq(customers.displayName, SARI)));
    await hear("delivered");
    expect((await lastText())?.body).toContain(`Paket ${CODE} sudah dibawa kurir, Kak.`);
  });

  it("selama pemilik yang melayani, statusnya tetap maju tetapi sistem tidak ikut menulis", async () => {
    await ship();
    await takeOver({ tenantId: storeId(), conversationId });
    const before = (await readChat()).length;
    await hear("in_transit");
    expect(await readOrder()).toMatchObject({ status: "shipped" });
    expect(await readChat()).toHaveLength(before);
  });

  it("batal: pesanannya kembali lunas dan agen mencari gantinya, dengan kunci pemesanan yang baru", async () => {
    const bookAt = vi.spyOn(mockShipping, "book");
    await ship();
    expect(await hear("cancelled")).toEqual([conversationId]);
    expect(await readOrder()).toMatchObject({ status: "paid" });
    expect(await inStore((tx) => tx.select().from(agentRuns).orderBy(desc(agentRuns.createdAt)).limit(1))).toMatchObject([{ triggerType: "shipment_event", status: "queued", goal: `Mengurus kiriman ${CODE}` }]);

    const llm = script(book(), tell());
    await work(await start(), llm);
    const { id } = await readOrder();
    expect(bookAt.mock.calls.map(([{ idemKey }]) => idemKey)).toEqual([`${id}:1`, `${id}:2`]);
    const [first, second] = await parcels();
    expect([first?.status, second?.status]).toEqual(["cancelled", "booked"]);
    expect(first?.waybill).not.toBe(second?.waybill);
    expect((await lastText())?.body).toContain(`Nomor resi: ${second?.waybill}`);
  });

  it("batal untuk kedua kali: pemilik yang menimbang", async () => {
    await ship();
    await hear("cancelled");
    await work(await start(), script(book(), tell()));
    await hear("cancelled", "lagi");
    const run = await start();
    await work(run, script(book(), tell()));
    expect(await readRun(run)).toMatchObject({ status: "waiting_approval" });
    expect((await readApprovals())[0]).toMatchObject({ toolName: "book_courier", policyReason: "Kurir untuk pesanan ini sudah batal 2 kali.", card: { evidence: expect.arrayContaining(["Kurirnya sudah batal 2 kali"]) } });
  });

  it("batal sesudah barangnya dibawa: pemilik memastikan barangnya dulu", async () => {
    await ship();
    await hear("in_transit");
    await hear("cancelled");
    expect(await readOrder()).toMatchObject({ status: "paid" });
    const run = await start();
    await work(run, script(book(), tell()));
    expect((await readApprovals())[0]).toMatchObject({ toolName: "book_courier", policyReason: expect.stringContaining("sesudah dibawa kurir") });
  });

  it("batal untuk pesanan yang dananya sudah kembali tidak memanggil agen", async () => {
    await ship();
    await setOrder({ status: "refunded" });
    expect(await hear("cancelled")).toEqual([]);
    expect(await readOrder()).toMatchObject({ status: "refunded" });
    expect(await runs()).toBe(1);
  });

  it("kurir yang sedang tidak bisa ditanya dicoba lagi nanti, dan tidak ada yang berubah", async () => {
    await ship();
    vi.spyOn(mockShipping, "getStatus").mockRejectedValueOnce(new ProviderError("mock", "unavailable", "TIMEOUT"));
    await hear("in_transit");
    expect(await readOrder()).toMatchObject({ status: "processing" });
    await ask("in_transit");
    expect(await readOrder()).toMatchObject({ status: "shipped" });
  });
});

it("pesanan lama tanpa percakapan pun bisa diurus kurirnya", async () => {
  const { id } = await readOrder("KTH-1015");
  conversationId = await inStore((tx) => queueEvent(tx, { tenantId: storeId(), orderId: id, trigger: "payment_event" }));
  await work(await start(), script({ calls: [call("book_courier", { order_code: "KTH-1015" })] }, { calls: [send("Paketnya sedang disiapkan, Kak.", { tracking_for: "KTH-1015" })] }));
  expect(await readOrder("KTH-1015")).toMatchObject({ status: "processing" });
  expect((await lastText())?.body).toContain("Dikirim dengan kurir instan (simulasi). Nomor resi: SIM-");
  expect(await inStore((tx) => tx.$count(shippingQuotes))).toBe(0); // Harga yang ditanyakan ulang bukan kutipan untuk pelanggan.
});
