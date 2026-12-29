import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { blockCustomer } from "@/agent/runtime/control";
import { startDueFollowups } from "@/agent/runtime/events";
import { startMission } from "@/agent/runtime/missions";
import type { Tracking } from "@/agent/tools/track-shipment";
import { agentRuns, auditLog, messages, orders, shipments } from "@/db/schema";
import { moveSimulatedParcel } from "@/domain/shipping/simulate";
import { ProviderError } from "@/integrations/errors";
import { mockShipping } from "@/integrations/shipping/mock";
import { addHours } from "@/lib/time";
import { call, freshStore, readOrderByCode, script, send, work } from "./agent-helpers";

const { inStore, storeId, startRun, tryToStart, readRun } = freshStore();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

const INTAN = "Mbak Intan", SHIPPED = "KTH-1013"; // Dibawa kurir sejak kemarin.
const track = (code: string) => ({ calls: [call("track_shipment", { order_code: code })] });

async function outcomeOf(run: Parameters<typeof readRun>[0]) {
  const step = (await readRun(run)).steps.findLast((one) => one.type === "tool_result" && one.toolName === "track_shipment");
  return step?.type === "tool_result" ? step.payload : null;
}
async function ask(customer: string, code: string) {
  const run = await startRun("Paketku sampai mana, Kak?", customer);
  await work(run, script(track(code), { calls: [send("Sebentar ya, Kak.")] }));
  return outcomeOf(run);
}
async function command(code: string) {
  const run = await startMission(storeId(), `Cek kiriman ${code}.`);
  await work(run, script(track(code)));
  return outcomeOf(run);
}
// Hanya catatan kurirnya yang berubah. Tokonya belum tahu, seperti webhook yang belum datang.
const moveParcel = (code: string, step: "delivered" | "cancelled") => inStore((tx) => moveSimulatedParcel(tx, { orderCode: code, step }));
const readParcel = (code: string) =>
  inStore(async (tx) => {
    const order = await readOrderByCode(tx, code);
    const [parcel] = await tx.select().from(shipments).where(eq(shipments.orderId, order.id));
    return { order: order.status, parcel: parcel?.status, waybill: parcel?.waybill ?? "" };
  });
const notices = () => inStore((tx) => tx.select().from(messages).where(like(messages.body, `Paket ${SHIPPED}%`)));
const ARRIVED = `Paket ${SHIPPED} sudah sampai, Kak. Terima kasih sudah belanja di sini!`;

describe("ditanya pelanggannya", () => {
  it("menceritakan perjalanan paketnya, tanpa nomor resi", async () => {
    const { waybill } = await readParcel(SHIPPED);
    const outcome = await ask(INTAN, SHIPPED);
    expect(outcome).toEqual({
      ok: true,
      data: { simulated: true, order_code: SHIPPED, courier: "reguler (simulasi)", status: "in_transit", has_waybill: true, news: [{ text: "Sedang diantar kurir", when: expect.stringMatching(/^\d+ jam lalu$/) }] },
    });
    expect(waybill).toMatch(/^SIM-/);
    expect(JSON.stringify(outcome)).not.toContain(waybill);
  });

  it("kabar yang baru diketahui langsung disimpan, dan agen sendiri yang menyampaikannya", async () => {
    await moveParcel(SHIPPED, "delivered");
    const { data } = (await ask(INTAN, SHIPPED)) as { data: Tracking };
    expect(data.status).toBe("delivered");
    expect(data.news.map(({ text }) => text)).toEqual(["Sudah diterima", "Sedang diantar kurir"]);
    expect(await readParcel(SHIPPED)).toMatchObject({ order: "delivered", parcel: "delivered" });
    expect(await notices()).toEqual([]);
  });

  it("kurir yang ternyata batal: penggantinya diurus lewat peristiwa terpisah, dan agennya tahu", async () => {
    await moveParcel(SHIPPED, "cancelled");
    expect(await ask(INTAN, SHIPPED)).toMatchObject({ ok: true, data: { status: "cancelled", has_waybill: false, note: expect.stringContaining("diurus sesudah ini") } });
    const [event] = await inStore((tx) => tx.select().from(agentRuns).where(eq(agentRuns.triggerType, "shipment_event")));
    expect(event).toMatchObject({ status: "queued", goal: `Mengurus kiriman ${SHIPPED}` });
  });

  it("yang dananya sudah dikembalikan tidak dijanjikan kurir pengganti", async () => {
    await inStore((tx) => tx.update(orders).set({ status: "refunded" }).where(eq(orders.code, SHIPPED)));
    await moveParcel(SHIPPED, "cancelled");
    const { data } = (await ask(INTAN, SHIPPED)) as { data: Tracking };
    expect(data.status).toBe("cancelled");
    expect(data.note).toBeUndefined();
    expect(await inStore((tx) => tx.$count(agentRuns, eq(agentRuns.triggerType, "shipment_event")))).toBe(0);
  });

  it("yang sudah sampai tidak ditanyakan lagi ke kurirnya", async () => {
    const getStatus = vi.spyOn(mockShipping, "getStatus");
    expect(await ask("Dimas Aryo", "KTH-1008")).toMatchObject({ ok: true, data: { status: "delivered" } });
    expect(getStatus).not.toHaveBeenCalled();
  });

  it.each([
    ["belum punya kurir", INTAN, "KTH-1015", "NOT_SHIPPED"],
    ["milik orang lain (INV-06)", "Sari Wulandari", SHIPPED, "UNKNOWN_ORDER"],
  ])("yang %s ditolak", async (_case, customer, code, error) => {
    expect(await ask(customer, code)).toMatchObject({ ok: false, error: { code: error } });
  });

  it("salah memilih pesanan: ditunjukkan paketnya yang masih di jalan", async () => {
    const messageOf = async (run: ReturnType<typeof ask>) => ((await run) as { error: { message: string } }).error.message;
    expect(await messageOf(ask(INTAN, "KTH-1015"))).toContain(`sedang dikirim: ${SHIPPED}.`);
    expect(await messageOf(ask("Fajar Nugroho", "KTH-1014"))).not.toContain("sedang dikirim"); // Paket orang lain tidak disebut (INV-06).
  });

  it("kurirnya sedang tidak menjawab: tidak ada yang berubah, dan agennya diberi tahu", async () => {
    await moveParcel(SHIPPED, "delivered");
    vi.spyOn(mockShipping, "getStatus").mockRejectedValue(new ProviderError("mock", "unavailable", "mati"));
    expect(await ask(INTAN, SHIPPED)).toMatchObject({ ok: false, error: { code: "PROVIDER_UNAVAILABLE" } });
    expect(await readParcel(SHIPPED)).toMatchObject({ order: "shipped", parcel: "in_transit" });
  });
});

// Webhook kurirnya tidak pernah datang, jadi yang pertama tahu agen yang sedang menindaklanjuti. Ia tidak sedang ditanya.
describe("diperiksa lagi saat waktu tindak lanjutnya tiba", () => {
  async function followUp() {
    const note = "Lihat lagi kiriman Intan.";
    await work(await startRun("Nanti kabari lagi ya", INTAN), script({ calls: [call("schedule_followup", { order_code: SHIPPED, hours: 5, note })] }, { calls: [send("Siap, Kak.")] }));
    const [conversationId = ""] = await inStore((tx) => startDueFollowups(tx, { tenantId: storeId(), now: addHours(new Date(), 72) }));
    const run = await tryToStart(conversationId);
    if (!run) throw new Error("Run tidak dibuat.");
    await work(run, script(track(SHIPPED), { text: "Sudah kuperiksa." }));
    return outcomeOf(run);
  }

  it("yang ternyata sudah sampai dikabarkan sistem, dan agennya tahu", async () => {
    await moveParcel(SHIPPED, "delivered");
    expect(await followUp()).toMatchObject({ ok: true, data: { status: "delivered", note: expect.stringContaining("sudah dikabari") } });
    expect((await notices()).map(({ body, sender }) => ({ body, sender }))).toEqual([{ body: ARRIVED, sender: "system" }]);
  });

  it("yang belum berubah tidak dikabarkan apa pun", async () => {
    const outcome = await followUp();
    expect(outcome).toMatchObject({ ok: true, data: { status: "in_transit" } });
    expect(JSON.stringify(outcome)).not.toContain("sudah dikabari");
    expect(await notices()).toEqual([]);
  });
});

describe("diperiksa lewat misi", () => {
  it("pelanggannya dikabari sistem, karena misinya tidak berbicara dengannya", async () => {
    await moveParcel(SHIPPED, "delivered");
    expect(await command(SHIPPED)).toMatchObject({ ok: true, data: { status: "delivered", note: expect.stringContaining("sudah dikabari") } });
    expect((await notices()).map(({ body, sender }) => ({ body, sender }))).toEqual([{ body: ARRIVED, sender: "system" }]);
    const delivered = and(eq(auditLog.action, "order.delivered"), eq(auditLog.actorType, "system"));
    expect(await inStore((tx) => tx.$count(auditLog, delivered))).toBe(1);
  });

  it("pelanggan yang diblokir tidak dikabari, dan laporannya tidak mengaku sudah", async () => {
    await moveParcel(SHIPPED, "delivered");
    await blockCustomer(storeId(), (await inStore((tx) => readOrderByCode(tx, SHIPPED))).customerId);
    const outcome = await command(SHIPPED);
    expect(outcome).toMatchObject({ ok: true, data: { status: "delivered" } });
    expect(JSON.stringify(outcome)).not.toContain("sudah dikabari");
    expect(await notices()).toEqual([]);
  });

  it("pesanan siapa pun boleh, termasuk yang tidak ada kabar barunya", async () => {
    expect(await command("KTH-1010")).toMatchObject({ ok: true, data: { order_code: "KTH-1010", status: "in_transit" } });
    expect(await inStore((tx) => tx.$count(auditLog, eq(auditLog.action, "order.delivered")))).toBe(0);
  });
});
