import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { decideApproval } from "@/agent/approvals/decide";
import { readChat } from "@/agent/console/chats";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { retry } from "@/agent/runtime/control";
import { appendStep } from "@/agent/runtime/history";
import { startMission } from "@/agent/runtime/missions";
import { startNextRun, answerCustomer, workOn } from "@/agent/runtime/triggers";
import { readStage } from "@/agent/trace/stage";
import { agentRuns, auditLog, customers, orders, payments, products, shipments, tenants } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { createSandbox } from "@/domain/demo/sandbox";
import { FIRST_SCENARIO, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { findSimulatedBill } from "@/domain/payments/simulate";
import { env } from "@/lib/env";
import { call, pay, send } from "./agent-helpers";
import { cleanUp, owner } from "./helpers";

const stores: { id: string }[] = [];
let tenantId: string;
let sari: string;

beforeEach(async () => {
  tenantId = (await createSandbox()).tenantId;
  stores.push({ id: tenantId });
  sari = await customerNamed("Sari Wulandari");
  return () => vi.restoreAllMocks();
});
afterAll(() => cleanUp(...stores));

const inStore = <T>(run: Parameters<typeof withTenant<T>>[1]) => withTenant(tenantId, run);
const stageOf = (customerId: string) => inStore((tx) => readStage(tx, customerId));
const say = (text: string, customerId = sari) => inStore((tx) => receiveCustomerMessage(tx, { tenantId, customerId, text }));
const customerNamed = (name: string) =>
  inStore(async (tx) => {
    const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name));
    return customer?.id ?? "";
  });
const runCount = () => inStore(async (tx) => (await tx.select({ id: agentRuns.id }).from(agentRuns)).length);

it("panggung kosong bagi pelanggan yang belum pernah menulis", async () => {
  const { view, abandoned } = await stageOf(sari);
  expect(view).toMatchObject({ customerId: sari, activity: "idle", askAgainMs: null, approvals: [], chat: [], runs: [] });
  expect(view.orders.map((order) => order.code)).toEqual(["KTH-1007"]);
  expect(abandoned).toEqual([]);
});

it("skenario 1 terlihat utuh: chat, pesanan dengan tautan bayar, dan Jejak tanpa alamat", async () => {
  const before = await stageOf(sari);
  const conversation = { tenantId, ...(await say(FIRST_SCENARIO.text)) };
  const waiting = await stageOf(sari);
  expect(waiting.view).toMatchObject({ activity: "working", askAgainMs: 0 });
  expect(waiting.view.cursor).toBeGreaterThan(before.view.cursor);

  await workOn(conversation);
  const { view, abandoned } = await stageOf(sari);
  expect(view).toMatchObject({ activity: "idle", askAgainMs: null });
  expect(abandoned).toEqual([]);
  expect(view.cursor).toBeGreaterThan(waiting.view.cursor);
  expect(view.chat.map(({ sender }) => sender)).toEqual(["customer", "agent"]);
  expect(view.orders[0]).toMatchObject({
    code: "KTH-1016",
    status: "awaiting_payment",
    totalIdr: 204_000,
    delivery: "reguler (simulasi) ke Tebet, Jakarta Selatan 12810",
    payUrl: expect.stringMatching(/^\/bayar\/mock-/),
  });

  const [trace] = view.runs;
  expect(trace).toMatchObject({ status: "completed", models: ["naskah"], mandateVersion: 1 });
  const tools = trace?.events.filter((event) => event.kind === "tool") ?? [];
  expect(tools.map(({ name }) => name)).toEqual([
    "update_plan", "search_products", "search_products", "get_customer_context", "check_shipping_rates",
    "update_plan", "upsert_draft_order", "update_plan", "create_payment_link", "send_customer_message", "update_plan",
  ]);
  for (const tool of tools) {
    expect(tool).toMatchObject({ state: "done", decision: { kind: "ALLOW" }, reason: expect.any(String) });
    expect(tool.sentence).not.toBe("");
  }
  expect(tools.find(({ name }) => name === "check_shipping_rates")).toMatchObject({ source: "kurir", isSimulated: true });
  expect(trace?.events.at(-1)).toMatchObject({ kind: "note", text: `Hasil: ${trace?.summary}` });

  // Jejak tidak memuat alamat dan telepon, walau agen menuliskannya di pesan dan argumennya.
  const shown = JSON.stringify(view.runs);
  for (const secret of ["Jl. Contoh No. 7", "0812-0000"]) expect(shown).not.toContain(secret);
  expect(shown).toContain("(disamarkan)");
});

it("bukti transfer contoh hanya bisa dilampirkan selama ada tagihan yang belum dibayar", async () => {
  const config = env();
  onTestFinished(() => void (config.FEATURE_TRANSFER_PROOF = true));
  const canAttach = async (name: string) => (await stageOf(await customerNamed(name))).view.canAttachProof;
  expect([await canAttach("Fajar Nugroho"), await canAttach("Mbak Intan"), await canAttach("Pembeli Iseng")]).toEqual([true, false, false]);
  config.FEATURE_TRANSFER_PROOF = false;
  expect(await canAttach("Fajar Nugroho")).toBe(false);
});

it("naskah mengenali teksnya walau didahului sapaan", async () => {
  await say("Halo kak");
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  expect((await stageOf(sari)).view.orders[0]).toMatchObject({ code: "KTH-1016", totalIdr: 204_000 });
});

// Naskahnya memakai alamat Sari yang tersimpan. Pelanggan lain diberi tahu apa yang bisa dicoba, bukan pesan galat.
it.each(["Yoga Pratama", "Pembeli Iseng"])("naskah menjawab %s dengan petunjuk, tanpa membuat pesanan", async (name) => {
  const customerId = await customerNamed(name);
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text, customerId)) });
  const { view } = await stageOf(customerId);
  expect(view.chat.at(-1)).toMatchObject({ sender: "agent", text: expect.stringContaining("Coba pilih langkah di Panduan") });
  expect(view.runs[0]?.status).toBe("completed");
  expect(view.orders.filter(({ code }) => code === "KTH-1016")).toEqual([]);
});

it("naskah berhenti dengan sopan saat stok toko contohnya habis", async () => {
  await inStore((tx) => tx.update(products).set({ stock: 1, reserved: 0 }).where(eq(products.sku, "KTH-HLM-200")));
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const { view } = await stageOf(sari);
  expect(view.chat.at(-1)?.text).toMatch(/^Maaf Kak, .*stok.*toko baru/);
  expect(view.orders.filter(({ code }) => code === "KTH-1016")).toEqual([]);
});

it("barang di satu pesanan diurutkan menurut nama, bukan menurut letak barisnya di basis data", async () => {
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const names = (await stageOf(sari)).view.orders[0]?.items.map(({ name }) => name) ?? [];
  expect(names).toHaveLength(2);
  expect(names).toEqual(names.toSorted());
});

// Satu run yang modelnya baru saja memanggil tool. Id panggilannya p1, p2, dan seterusnya.
async function runCalling(text: string, ...calls: ReturnType<typeof call>[]) {
  const run = await startNextRun(tenantId, (await say(text)).conversationId);
  if (!run) throw new Error("Run tidak dibuat.");
  const toolCalls = calls.map((toolCall, index) => ({ id: `p${index + 1}`, ...toolCall }));
  const payload = { text: "", toolCalls, usage: { inputTokens: 0, outputTokens: 0 }, model: "uji" };
  await inStore((tx) => appendStep(tx, run, { type: "model", payload, providerRaw: null, durationMs: 0 }));
  return run;
}

it("alamat tetap disamarkan di run berikutnya, saat agen membacanya dari pesanan yang sudah ada", async () => {
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  await runCalling("Dikirim ke mana ya?", send("Ke Jl. Contoh No. 7, Tebet ya Kak."));
  const shown = JSON.stringify((await stageOf(sari)).view.runs[0]);
  expect(shown).toContain("Ke (alamat disamarkan), Tebet ya Kak.");
  expect(shown).not.toContain("Jl. Contoh No. 7");
});

it("alamat baru yang belum tersimpan di pesanan mana pun ikut disamarkan, juga di dalam kalimat", async () => {
  const destination = { street: "Jl. Cempaka 12", city: "Bogor" };
  await runCalling("Kirim ke rumah baruku", call("upsert_draft_order", { destination }), send("Ke Jl. Cempaka 12, Bogor ya Kak?"));
  const shown = JSON.stringify((await stageOf(sari)).view.runs[0]);
  expect(shown).toContain("Ke (alamat disamarkan), Bogor ya Kak?");
  expect(shown).not.toContain("Jl. Cempaka 12");
});

it("alasan yang bukan teks tidak dibawa ke layar", async () => {
  await runCalling("Halo", call("search_products", { reason: { teks: "x" }, query: "halimun" }));
  expect((await stageOf(sari)).view.runs[0]?.events.at(-1)).toMatchObject({ kind: "tool", reason: null });
});

it("Jejak menampilkan keputusan yang terakhir dipakai, bukan yang dibuat sebelum prosesnya mati", async () => {
  const run = await runCalling("Halo", call("search_products", { query: "halimun" }));
  const decided = { type: "policy", callId: "p1", toolName: "search_products" } as const;
  await inStore(async (tx) => {
    await appendStep(tx, run, { ...decided, payload: { kind: "ALLOW", ruleId: "BAWAAN", mandateVersion: 1 } });
    await appendStep(tx, run, { ...decided, payload: { kind: "DENY", ruleId: "STATUS-JEDA", reason: "Restu sedang dijeda.", mandateVersion: 1 } });
  });
  const [trace] = (await stageOf(sari)).view.runs;
  expect(trace?.events.at(-1)).toMatchObject({ kind: "tool", decision: { ruleId: "STATUS-JEDA" } });
});

it("daftar di bawah panggung ikut berubah begitu agen mengamankan stok", async () => {
  const halimunOf = (view: { contents: { products: { sku: string }[] } }) => view.contents.products.find(({ sku }) => sku === "KTH-HLM-200");
  const { view: before } = await stageOf(sari);
  expect(before.contents.orders[0]).toMatchObject({ code: "KTH-1015", customerName: "Mbak Intan" });
  expect(halimunOf(before)).toMatchObject({ stock: 24, reserved: 1 });

  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const { view: after } = await stageOf(sari);
  expect(after.contents.orders[0]).toMatchObject({ code: "KTH-1016", customerName: "Sari Wulandari", totalIdr: 204_000, age: "baru saja" });
  expect(halimunOf(after)).toMatchObject({ stock: 24, reserved: 3 });
});

it("hanya menampilkan percakapan pelanggan yang dipilih", async () => {
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const { view } = await stageOf(await customerNamed("Yoga Pratama"));
  expect(view).toMatchObject({ chat: [], runs: [], orders: [], activity: "idle" });
});

it("misi tampil di Jejak siapa pun yang sedang dibuka, berurutan dengan run percakapannya", async () => {
  const yoga = await customerNamed("Yoga Pratama");
  const triggers = async (customerId: string) => (await stageOf(customerId)).view.runs.map(({ trigger }) => trigger);
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  expect((await stageOf(yoga)).view.isMissionActive).toBe(false);

  await startMission(tenantId, MISSION_TEMPLATES[0].text);
  await workOn({ tenantId, conversationId: null });
  expect((await stageOf(yoga)).view).toMatchObject({ isMissionActive: true, askAgainMs: 5_000, runs: [{ trigger: "owner_mission", status: "waiting_approval" }] });
  expect(await triggers(sari)).toEqual(["owner_mission", "customer_message"]);

  await workOn({ tenantId, ...(await say("Halo")) });
  expect(await triggers(sari)).toEqual(["customer_message", "owner_mission", "customer_message"]);

  // Cukup misi yang terakhir. Yang lama tidak menggeser run percakapannya.
  await owner`update agent_runs set status = 'completed', finished_at = now() where tenant_id = ${tenantId} and scope = 'mission'`;
  await startMission(tenantId, "Tagih lagi");
  expect(await triggers(sari)).toEqual(["owner_mission", "customer_message", "customer_message"]);
});

// Misi yang menunggu restu mulai lebih dulu, tetapi dilanjutkan dan selesai belakangan.
it("yang sedang dikerjakan paling atas, lalu yang terakhir selesai", async () => {
  const shown = async () => (await stageOf(sari)).view.runs.map(({ trigger, status }) => [trigger, status]);
  await startMission(tenantId, MISSION_TEMPLATES[0].text);
  await workOn({ tenantId, conversationId: null });
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  expect(await shown()).toEqual([["customer_message", "completed"], ["owner_mission", "waiting_approval"]]);

  const [card] = (await stageOf(sari)).view.approvals;
  await decideApproval({ tenantId, approvalId: card?.id ?? "" }, { kind: "approve", messagesSeen: 0 });
  expect(await shown()).toEqual([["owner_mission", "running"], ["customer_message", "completed"]]);
  await workOn({ tenantId, conversationId: null });
  expect(await shown()).toEqual([["owner_mission", "completed"], ["customer_message", "completed"]]);
});

describe("yang macet", () => {
  const broken: LlmClient = { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) };
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("membawa run penyebabnya, walau sesudahnya pelanggan sudah berkali-kali dijawab", async () => {
    await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
    const { orders: [order] } = (await stageOf(sari)).view;
    const [conversationId = ""] = await pay(tenantId, order?.payUrl?.replace("/bayar/", "") ?? "");
    await workOn({ tenantId, conversationId }, { llm: broken });
    await workOn({ tenantId, ...(await say("Halo")) }, { llm: broken });
    for (const text of ["Buka jam berapa?", "Makasih ya"]) await workOn({ tenantId, ...(await say(text)) });

    const { view } = await stageOf(sari);
    expect(view.runs.map(({ trigger }) => trigger)).toEqual(Array(3).fill("customer_message"));
    expect(view).toMatchObject({ activity: "stuck", stuckRun: { trigger: "payment_event", status: "failed" } });
    expect(await inStore((tx) => readChat(tx, conversationId))).toMatchObject({ activity: "stuck", newsRun: { trigger: "payment_event", status: "failed" } });

    await retry({ tenantId, conversationId });
    await workOn({ tenantId, conversationId });
    expect((await stageOf(sari)).view).toMatchObject({ activity: "idle", stuckRun: null, runs: [{ trigger: "payment_event", status: "completed" }, {}, {}] });
    expect(await inStore((tx) => readChat(tx, conversationId))).toMatchObject({ newsRun: { trigger: "payment_event", status: "completed" } });
  });

  it("karena pesannya tidak terjawab: run terakhir yang gagal, bukan yang berhasil sebelumnya", async () => {
    await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
    await workOn({ tenantId, ...(await say("Halo")) }, { llm: broken });
    expect((await stageOf(sari)).view).toMatchObject({ activity: "stuck", stuckRun: { trigger: "customer_message", status: "failed", goal: "Menjawab pesan Sari Wulandari" } });
    expect((await stageOf(await customerNamed("Yoga Pratama"))).view.stuckRun).toBeNull();
  });

  // Pesannya tetap belum terjawab walau pembayaran yang masuk sesudahnya berhasil diurus.
  it("yang dibawa kegagalan terakhir miliknya sendiri, bukan run yang lebih baru", async () => {
    await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
    const { orders: [order] } = (await stageOf(sari)).view;
    for (const text of ["Halo", "Halo?"]) await workOn({ tenantId, ...(await say(text)) }, { llm: broken });
    const lastFailure = (await stageOf(sari)).view.runs[0]?.id;
    await workOn({ tenantId, ...(await say("Halo", await customerNamed("Yoga Pratama"))) }, { llm: broken });
    const [conversationId = ""] = await pay(tenantId, order?.payUrl?.replace("/bayar/", "") ?? "");
    await workOn({ tenantId, conversationId });
    expect((await stageOf(sari)).view).toMatchObject({ activity: "stuck", stuckRun: { id: lastFailure, status: "failed" }, runs: [{ trigger: "payment_event", status: "completed" }, {}, {}] });
  });
});

// Kabarnya datang lewat webhook, bisa beberapa detik sesudah pembelinya kembali dari halaman bayar.
it("selama penyedia asli ditunggu kabarnya, layar bertanya sesekali", async () => {
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const askAgain = async (customerId = sari) => (await stageOf(customerId)).view.askAgainMs;
  const isMine = inArray(payments.orderId, await inStore(async (tx) => (await tx.select({ id: orders.id }).from(orders).where(eq(orders.code, "KTH-1016"))).map(({ id }) => id)));
  await inStore((tx) => tx.update(payments).set({ provider: "xendit" }).where(isMine));
  expect(await askAgain()).toBe(5_000);
  expect(await askAgain(await customerNamed("Yoga Pratama"))).toBeNull();
  await inStore((tx) => tx.update(payments).set({ status: "expired" }).where(isMine));
  expect(await askAgain()).toBeNull();

  const dimas = await customerNamed("Dimas Aryo"); // KTH-1010 miliknya sedang di jalan.
  expect(await askAgain(dimas)).toBeNull();
  await inStore((tx) => tx.update(shipments).set({ provider: "biteship" }).where(eq(shipments.status, "in_transit")));
  expect(await askAgain(dimas)).toBe(5_000);
  await inStore((tx) => tx.update(shipments).set({ status: "delivered" }).where(eq(shipments.status, "in_transit")));
  expect(await askAgain(dimas)).toBeNull();
});

// Pembayaran dan kurir sungguhan tidak bisa dipura-purakan.
it("tombol simulasi hanya ada selama penyedianya simulasi", async () => {
  const [fajar, dimas] = [await customerNamed("Fajar Nugroho"), await customerNamed("Dimas Aryo")];
  const steps = async () => [await stageOf(fajar), await stageOf(dimas)].map(({ view }) => view.orders.flatMap(({ demoSteps }) => demoSteps));
  expect(await steps()).toEqual([["pay"], ["delivered", "cancelled"]]);
  await inStore((tx) => tx.update(payments).set({ provider: "xendit" }));
  await inStore((tx) => tx.update(shipments).set({ provider: "biteship" }));
  expect(await steps()).toEqual([[], []]);
});

it("pesan beruntun menunggu yang terakhir, lalu dijawab dalam satu run", async () => {
  const first = { tenantId, ...(await say("Halo kak")) };
  const second = { tenantId, ...(await say("mau tanya")) };
  await answerCustomer(first, 0);
  expect(await runCount()).toBe(0); // Sudah disusul pesan lain, jadi pekerja pesan ini mundur.
  await answerCustomer(second, 0);
  expect(await runCount()).toBe(1);
  expect((await stageOf(sari)).view.chat.map(({ sender }) => sender)).toEqual(["customer", "customer", "agent"]);
});

it("pekerjaan yang ditinggal ditandai di seluruh toko, juga saat yang dibuka pelanggan lain", async () => {
  const { conversationId } = await say("Halo");
  await owner`update messages set created_at = now() - interval '1 minute' where conversation_id = ${conversationId}`;
  const yoga = await customerNamed("Yoga Pratama");
  expect(await stageOf(yoga)).toMatchObject({ abandoned: [conversationId], view: { activity: "idle", askAgainMs: 0 } });
  expect(await stageOf(sari)).toMatchObject({ abandoned: [conversationId], view: { activity: "working", askAgainMs: 0 } });

  await workOn({ tenantId, conversationId });
  expect(await stageOf(sari)).toMatchObject({ abandoned: [], view: { activity: "idle", askAgainMs: null } });
});

it("tidak menunggu agen yang sedang dijeda", async () => {
  await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
  await say("Halo");
  expect((await stageOf(sari)).view).toMatchObject({ activity: "idle", askAgainMs: null });
});

it("membayar dua kali hanya melunasi satu kali", async () => {
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const providerRef = (await stageOf(sari)).view.orders[0]?.payUrl?.replace("/bayar/", "") ?? "";
  expect(await inStore((tx) => findSimulatedBill(tx, providerRef))).toMatchObject({
    status: "pending", amountIdr: 204_000, orderCode: "KTH-1016", storeName: "Kopi Tepi Hujan",
  });

  await Promise.all([pay(tenantId, providerRef), pay(tenantId, providerRef)]);
  await pay(tenantId, providerRef);

  const [order] = await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016")));
  const [payment] = await inStore((tx) => tx.select().from(payments).where(eq(payments.providerRef, providerRef)));
  const [halimun] = await inStore((tx) => tx.select().from(products).where(eq(products.sku, "KTH-HLM-200")));
  const paidLogs = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.paid")));
  expect(order?.status).toBe("paid");
  expect(payment).toMatchObject({ status: "paid", raw: { mock_status: "paid" } });
  expect(halimun).toMatchObject({ stock: 22, reserved: 1 });
  expect(paidLogs).toHaveLength(1);
  expect((await stageOf(sari)).view.orders[0]).toMatchObject({ status: "paid", payUrl: null });
});

it("tagihan yang sudah diganti tidak bisa dibayar", async () => {
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) });
  const providerRef = (await stageOf(sari)).view.orders[0]?.payUrl?.replace("/bayar/", "") ?? "";
  await workOn({ tenantId, ...(await say(FIRST_SCENARIO.text)) }); // Pesanan baru menggantikan yang lama.
  expect(await pay(tenantId, providerRef)).toEqual([]);

  const saved = await inStore((tx) => tx.select({ code: orders.code, status: orders.status }).from(orders));
  expect(saved.find(({ code }) => code === "KTH-1016")?.status).toBe("cancelled");
  expect(saved.find(({ code }) => code === "KTH-1017")?.status).toBe("awaiting_payment");
});
