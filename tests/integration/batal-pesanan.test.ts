import { and, desc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_ACTIONS } from "@/agent/policy/mandate";
import { settlePayment } from "@/agent/runtime/events";
import { startMission } from "@/agent/runtime/missions";
import { auditLog, customers, orders, payments, products } from "@/db/schema";
import { readOrder } from "@/domain/orders/detail";
import { listOldBills } from "@/domain/payments/bill";
import { paySimulatedBill } from "@/domain/payments/simulate";
import { mockPayments } from "@/integrations/payments/mock";
import { call, freshStore, readOrderByCode, saveDraft, script, send, work } from "./agent-helpers";

const { inStore, storeId, startRun, readRun, readApprovals, setMandate, decide } = freshStore();
const cancel = (code: string) => ({ calls: [call("cancel_order", { order_code: code })] });

// Hasil cancel_order yang terakhir di run ini.
async function outcomeOf(run: Parameters<typeof readRun>[0]) {
  const step = (await readRun(run)).steps.findLast((one) => one.type === "tool_result" && one.toolName === "cancel_order");
  return step?.type === "tool_result" ? step.payload : null;
}
async function askToCancel(customer: string, code: string) {
  const run = await startRun("Batalin aja ya", customer);
  await work(run, script(cancel(code), { calls: [send("Baik, Kak.")] }));
  return outcomeOf(run);
}
async function command(code: string) {
  const run = await startMission(storeId(), `Batalkan ${code}.`);
  await work(run, script(cancel(code)));
  return outcomeOf(run);
}

const readState = (code: string) =>
  inStore(async (tx) => {
    const order = await readOrderByCode(tx, code);
    const [bill] = await tx.select().from(payments).where(eq(payments.orderId, order.id));
    const [customer] = await tx.select().from(customers).where(eq(customers.id, order.customerId));
    const [halimun] = await tx.select().from(products).where(eq(products.sku, "KTH-HLM-200"));
    return { status: order.status, bill: bill?.status, orderCount: customer?.orderCount ?? 0, reserved: halimun?.reserved ?? 0 };
  });

describe("dibatalkan pelanggannya sendiri", () => {
  it("yang belum dibayar: tagihannya ditutup, stoknya dilepas, dan tercatat di pesanannya", async () => {
    const before = await readState("KTH-1014");
    expect(await askToCancel("Fajar Nugroho", "KTH-1014")).toEqual({ ok: true, data: { order_code: "KTH-1014", status: "cancelled" } });
    expect(await readState("KTH-1014")).toEqual({ status: "cancelled", bill: "expired", orderCount: before.orderCount - 1, reserved: before.reserved - 1 });
    const detail = await inStore((tx) => readOrder(tx, "KTH-1014"));
    expect(detail?.timeline.at(-1)).toMatchObject({ text: "Pesanan KTH-1014 dibatalkan: diminta pelanggan", actor: "agent", isApproved: false });
    // Tautannya masih hidup di penyedianya. Penutupannya dikerjakan sesudah run ini, bersama tagihan lama yang lain.
    const waiting = await inStore((tx) => listOldBills(tx, new Date()));
    const { id } = await inStore((tx) => readOrderByCode(tx, "KTH-1014"));
    expect(waiting.map(({ orderId }) => orderId)).toContain(id);
  });

  it("draf yang belum pernah ditagih tidak mengurangi jumlah pesanannya", async () => {
    const run = await startRun("Batalin aja ya", "Mbak Intan");
    const conversationId = (await readRun(run)).conversationId ?? "";
    await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: "Mbak Intan" }));
    const before = await readState("KTH-1016");
    await work(run, script(cancel("KTH-1016"), { calls: [send("Baik, Kak.")] }));
    expect(await readState("KTH-1016")).toEqual({ status: "cancelled", bill: undefined, orderCount: before.orderCount, reserved: before.reserved - 1 });
  });

  it.each([
    ["sudah dibayar", "Mbak Intan", "KTH-1015", "issue_refund"],
    ["sudah dibawa kurir", "Mbak Intan", "KTH-1013", "ask_owner"],
    ["sudah sampai", "Dimas Aryo", "KTH-1008", "ask_owner"],
  ])("yang %s ditolak, dengan jalan yang benar di alasannya", async (_case, customer, code, instead) => {
    const before = await readState(code);
    expect(await askToCancel(customer, code)).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: expect.stringContaining(instead) } });
    expect(await readState(code)).toEqual(before);
  });

  it("yang sudah batal tidak dibatalkan dua kali", async () => {
    await askToCancel("Fajar Nugroho", "KTH-1014");
    const before = await readState("KTH-1014");
    expect(await askToCancel("Fajar Nugroho", "KTH-1014")).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: "KTH-1014 memang sudah dibatalkan." } });
    expect(await readState("KTH-1014")).toEqual(before);
  });

  it("pesanan orang lain dianggap tidak ada (INV-06)", async () => {
    expect(await askToCancel("Sari Wulandari", "KTH-1014")).toMatchObject({ ok: false, error: { code: "UNKNOWN_ORDER" } });
    expect(await readState("KTH-1014")).toMatchObject({ status: "awaiting_payment" });
  });

  // Lia sudah membayar, tetapi kabarnya belum sampai ke toko. Hanya penyedianya yang tahu.
  it("yang menurut penyedianya sudah dibayar tidak dibatalkan", async () => {
    expect(await askToCancel("Lia Kusuma", "KTH-1011")).toMatchObject({ ok: false, error: { code: "ALREADY_PAID", message: expect.stringContaining("check_payment_status") } });
    expect(await readState("KTH-1011")).toMatchObject({ status: "awaiting_payment", bill: "pending" });
  });

  it("yang dibayar tepat sebelum disimpan juga tidak dibatalkan", async () => {
    const getStatus = mockPayments.getStatus;
    vi.spyOn(mockPayments, "getStatus").mockImplementation(async (bill) => {
      const state = await getStatus(bill);
      await inStore(async (tx) => {
        const { id: orderId } = await readOrderByCode(tx, "KTH-1014");
        await paySimulatedBill(tx, bill.providerRef);
        await settlePayment(tx, { tenantId: storeId(), orderId, now: new Date() });
      });
      return state;
    });
    expect(await askToCancel("Fajar Nugroho", "KTH-1014")).toMatchObject({ ok: false, error: { code: "ORDER_CHANGED" } });
    expect(await readState("KTH-1014")).toMatchObject({ status: "paid", bill: "paid" });
  });
});

describe("lewat perintah pemilik", () => {
  it("pesanan siapa pun, dan agennya diingatkan bahwa pelanggannya belum tahu", async () => {
    expect(await command("KTH-1012")).toEqual({ ok: true, data: { order_code: "KTH-1012", status: "cancelled", note: expect.stringContaining("belum diberi tahu") } });
    const [last] = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.cancelled")).orderBy(desc(auditLog.id)).limit(1));
    expect(last).toMatchObject({ actorType: "agent", summary: "Pesanan KTH-1012 dibatalkan: diperintahkan pemilik" });
  });

  it("yang sudah dibayar tetap harus lewat refund", async () => {
    expect(await command("KTH-1015")).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: expect.stringContaining("issue_refund") } });
  });
});

describe("bila pemilik ingin memutuskan setiap pembatalan", () => {
  async function askOwner() {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, cancel_order: "ask" } });
    const run = await startRun("Batalin aja ya", "Fajar Nugroho");
    const llm = script(cancel("KTH-1014"), { calls: [send("Baik, Kak.")] });
    await work(run, llm);
    return { run, resume: () => work(run, llm) };
  }

  it("kartunya menyebut apa yang hilang, dan baru dikerjakan sesudah disetujui", async () => {
    const { run, resume } = await askOwner();
    const [approval] = await readApprovals();
    expect(approval).toMatchObject({ status: "pending", ruleId: "MND-AKSI" });
    expect(approval?.card).toMatchObject({
      title: "Batalkan pesanan KTH-1014",
      button: "Batalkan pesanan",
      impact: [
        { label: "Barang", after: "2 Keripik Talas 150 g, 1 Kopi Arabika Halimun 200 g" },
        { label: "Total", after: "Rp141.000, belum dibayar" },
        { label: "Tagihan", after: "Ditutup, tautan bayarnya tidak berlaku lagi" },
        { label: "Stok", after: "Barangnya bisa dijual lagi" },
      ],
      evidence: ["Fajar Nugroho: 1 pesanan, total belanja Rp0", "Dipesan 26 jam lalu"],
    });
    expect(await readState("KTH-1014")).toMatchObject({ status: "awaiting_payment" });

    await decide({ kind: "approve" });
    await resume();
    expect(await outcomeOf(run)).toMatchObject({ ok: true });
    expect((await inStore((tx) => readOrder(tx, "KTH-1014")))?.timeline.at(-1)).toMatchObject({ actor: "agent", isApproved: true });
  });

  it("ditolak: pesanannya tetap menunggu dibayar", async () => {
    const { resume } = await askOwner();
    await decide({ kind: "reject" });
    await resume();
    expect(await readState("KTH-1014")).toMatchObject({ status: "awaiting_payment", bill: "pending" });
  });

  it("kartu misi menyebut pelanggannya, karena tidak ada percakapan yang menunjukkannya", async () => {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, cancel_order: "ask" } });
    await work(await startMission(storeId(), "Batalkan KTH-1012."), script(cancel("KTH-1012")));
    expect((await readApprovals())[0]?.card.impact[0]).toEqual({ label: "Pelanggan", after: "Bu Ratna" });
  });
});

it("yang lunas selagi kartunya dibaca tidak jadi dibatalkan", async () => {
  await setMandate({ actions: { ...DEFAULT_ACTIONS, cancel_order: "ask" } });
  const run = await startRun("Batalin aja ya", "Fajar Nugroho");
  const llm = script(cancel("KTH-1014"), { calls: [send("Baik, Kak.")] });
  await work(run, llm);
  await inStore(async (tx) => {
    const { id: orderId } = await readOrderByCode(tx, "KTH-1014");
    const [bill] = await tx.select().from(payments).where(and(eq(payments.orderId, orderId), eq(payments.status, "pending")));
    await paySimulatedBill(tx, bill?.providerRef ?? "");
    await settlePayment(tx, { tenantId: storeId(), orderId, now: new Date() });
  });
  await decide({ kind: "approve" });
  await work(run, llm);
  expect(await outcomeOf(run)).toMatchObject({ ok: false, error: { code: "STALE" } });
  expect(await inStore(async (tx) => (await tx.select().from(orders).where(eq(orders.code, "KTH-1014")))[0]?.status)).toBe("paid");
});
