import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { appendStep } from "@/agent/runtime/history";
import { startMission } from "@/agent/runtime/missions";
import { simulateStep } from "@/agent/runtime/simulate";
import { workOn } from "@/agent/runtime/triggers";
import { listActiveRuns, listRuns } from "@/agent/trace/runs";
import { conversations } from "@/db/schema";
import { listActivity } from "@/domain/audit/latest";
import { transferConversation } from "@/domain/conversations/transfer";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { readToday } from "@/domain/store/today";
import { call, freshStore, script, work } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say, decide, startRun } = freshStore();

describe("angka hari ini", () => {
  // Pukul 10.00 WIB. Semua yang ada di toko contoh dianggap lebih lama, lalu beberapa dipindahkan ke sekitar tengah malam.
  const now = new Date("2026-06-10T03:00:00Z");
  const BEFORE_MIDNIGHT = "2026-06-09T16:30:00Z"; // 23.30 WIB, kemarin
  const AFTER_MIDNIGHT = "2026-06-09T17:30:00Z"; // 00.30 WIB, hari ini, walau di UTC masih kemarin
  const today = () => inStore((tx) => readToday(tx, now));
  const moveOrder = (code: string, time: string) => owner`update orders set created_at = ${time} where tenant_id = ${storeId()} and code = ${code}`;
  const movePayment = (code: string, time: string) =>
    owner`update payments set paid_at = ${time} where tenant_id = ${storeId()} and order_id = (select id from orders where tenant_id = ${storeId()} and code = ${code})`;

  beforeEach(async () => {
    await owner`update orders set created_at = '2026-06-01T00:00:00Z' where tenant_id = ${storeId()}`;
    await owner`update payments set paid_at = '2026-06-01T00:00:00Z' where tenant_id = ${storeId()} and paid_at is not null`;
  });

  it("menghitung pesanan dan omzet menurut hari WIB, bukan UTC", async () => {
    expect(await today()).toMatchObject({ newOrders: 0, incomeIdr: 0 });
    await moveOrder("KTH-1013", BEFORE_MIDNIGHT);
    await movePayment("KTH-1013", BEFORE_MIDNIGHT);
    expect(await today()).toMatchObject({ newOrders: 0, incomeIdr: 0 });
    await moveOrder("KTH-1015", AFTER_MIDNIGHT);
    await movePayment("KTH-1015", AFTER_MIDNIGHT);
    expect(await today()).toMatchObject({ newOrders: 1, incomeIdr: 148_000 });
  });

  it("omzet dikurangi yang sudah dikembalikan, dan pesanan yang batal tidak dihitung", async () => {
    await movePayment("KTH-1015", AFTER_MIDNIGHT);
    await owner`update payments set refunded_idr = 65000 where tenant_id = ${storeId()} and amount_idr = 148000`;
    await moveOrder("KTH-1011", AFTER_MIDNIGHT);
    await owner`update orders set status = 'cancelled' where tenant_id = ${storeId()} and code = 'KTH-1011'`;
    expect(await today()).toMatchObject({ newOrders: 0, incomeIdr: 83_000 });
  });

  it("menunggu dibayar dan siap dikirim dihitung semuanya, berapa pun umurnya", async () => {
    await moveOrder("KTH-1012", "2026-05-30T00:00:00Z");
    expect(await today()).toMatchObject({
      awaiting: { count: 3, totalIdr: 468_000, oldestAt: new Date("2026-05-30T00:00:00Z") },
      toShip: [{ code: "KTH-1015", customerName: "Mbak Intan" }],
    });
    await owner`update orders set status = 'cancelled' where tenant_id = ${storeId()} and status in ('awaiting_payment', 'paid')`;
    expect(await today()).toMatchObject({ awaiting: { count: 0, totalIdr: 0, oldestAt: null }, toShip: [] });
  });
});

describe("yang sedang dikerjakan", () => {
  it("menyebut tujuan dan langkah terakhirnya, tanpa run yang menunggu restu atau sudah selesai", async () => {
    expect(await inStore(listActiveRuns)).toEqual([]);
    const run = await startRun("Halimun ada?");
    expect(await inStore(listActiveRuns)).toEqual([{ id: run.runId, goal: "Menjawab pesan Sari Wulandari", startedAt: expect.any(Date), lastStep: null }]);
    const payload = { text: "", toolCalls: [{ id: "p1", ...call("search_products", { query: "halimun" }) }], usage: { inputTokens: 0, outputTokens: 0 }, model: "uji" };
    await inStore((tx) => appendStep(tx, run, { type: "model", payload, providerRaw: null, durationMs: 0 }));
    expect(await inStore(listActiveRuns)).toMatchObject([{ lastStep: { sentence: expect.stringContaining("halimun") } }]);
    const also = { ...payload, toolCalls: [{ id: "p2", ...call("search_products", { query: "teh" }) }, { id: "p3", ...call("search_products", { query: "madu" }) }] };
    const answered = { type: "tool_result", callId: "p3", toolName: "search_products", payload: { ok: true, data: { products: [] } }, durationMs: 0 } as const;
    await inStore((tx) => appendStep(tx, run, { type: "model", payload: also, providerRaw: null, durationMs: 0 }));
    await inStore((tx) => appendStep(tx, run, { ...answered, callId: "p1" }));
    await inStore((tx) => appendStep(tx, run, answered));
    expect(await inStore(listActiveRuns), "yang masih dikerjakan, bukan yang terakhir diminta").toMatchObject([{ lastStep: { sentence: expect.stringContaining("teh"), isRunning: true } }]);

    await workOn({ tenantId: storeId(), ...(await say(DISCOUNT_SCENARIO.text, "Dimas Aryo")) });
    expect((await inStore(listActiveRuns)).map(({ id }) => id)).toEqual([run.runId]);
  });

  it("pembayaran yang baru masuk belum ikut selama masih antre", async () => {
    await workOn({ tenantId: storeId(), ...(await say(FIRST_SCENARIO.text)) });
    await simulateStep(storeId(), { orderCode: "KTH-1016", step: "pay" });
    expect((await inStore((tx) => listRuns(tx)))[0]).toMatchObject({ goal: "Mengurus pembayaran KTH-1016", status: "queued" });
    expect(await inStore(listActiveRuns)).toEqual([]);
  });
});

describe("aktivitas terbaru", () => {
  const activity = () => inStore(listActivity);

  it("yang terbaru di atas, dengan nama pelanggan atau kode pesanannya", async () => {
    await workOn({ tenantId: storeId(), ...(await say(FIRST_SCENARIO.text)) });
    const [latest, ...earlier] = await activity();
    expect(latest).toMatchObject({ action: "message.sent", actor: "agent", customerName: "Sari Wulandari" });
    expect(earlier).toContainEqual(expect.objectContaining({ action: "order.billed", orderCode: "KTH-1016", isApproved: false }));
    expect(earlier.map(({ action }) => action)).not.toContain("run.completed");
  });

  it("membedakan aksi agen yang sudah direstui, dan aksi pemilik sendiri", async () => {
    const conversation = { tenantId: storeId(), ...(await say(DISCOUNT_SCENARIO.text, "Dimas Aryo")) };
    await workOn(conversation);
    await decide({ kind: "approve" });
    await workOn(conversation);
    await inStore((tx) => transferConversation(tx, conversation, "taken_over"));
    const rows = await activity();
    expect(rows[0]).toMatchObject({ action: "conversation.taken_over", actor: "owner", customerName: "Dimas Aryo" });
    expect(rows).toContainEqual(expect.objectContaining({ action: "order.discounted", actor: "agent", isApproved: true }));
    expect(await inStore((tx) => tx.select({ status: conversations.status }).from(conversations).where(eq(conversations.id, conversation.conversationId)))).toEqual([{ status: "human" }]);
  });

  it("pesan dari misi disebut sekali, sebagai aksi yang direstui", async () => {
    const run = await startMission(storeId(), MISSION_TEMPLATES[0].text);
    const reminder = { order_code: "KTH-1012", text: "Halo Bu Ratna, pesanannya masih jadi?", payment_link: true };
    const llm = script({ calls: [call("send_bulk_messages", { messages: [reminder] })] }, { text: "Bu Ratna sudah diingatkan." });
    await work(run, llm);
    await decide({ kind: "approve" });
    await work(run, llm);
    const rows = await activity();
    expect(rows).toContainEqual(expect.objectContaining({ action: "order.messaged", orderCode: "KTH-1012", isApproved: true }));
    expect(rows.map(({ action }) => action)).not.toContain("message.sent");
  });

  it("paling banyak delapan baris", async () => {
    for (let count = 0; count < 10; count += 1) await say(`Pesan ${count}`);
    expect(await activity()).toHaveLength(8);
  });
});
