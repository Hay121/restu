import { describe, expect, it } from "vitest";
import { startMission } from "@/agent/runtime/missions";
import type { FoundOrders } from "@/agent/tools/query-orders";
import { call, freshStore, script, work } from "./agent-helpers";

const { storeId, startRun, readRun, resultsOf } = freshStore();

const GOAL = "Tagih semua pesanan yang belum dibayar lebih dari 24 jam.";
// Satu misi yang modelnya mengikuti naskah. Hasil tiap panggilan dibaca dari langkah yang tersimpan.
async function mission(...turns: Parameters<typeof script>) {
  const run = await startMission(storeId(), GOAL);
  const llm = script(...turns);
  await work(run, llm);
  return { run, llm, results: await outputsOf(run) };
}
const outputsOf = async (run: Parameters<typeof readRun>[0]) =>
  (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" ? [step.payload.ok ? step.payload.data : step.payload.error] : []));

describe("mencari pesanan", () => {
  const search = async (args: object) => (await mission({ calls: [call("query_orders", args)] })).results[0] as FoundOrders;
  const codesOf = ({ orders }: FoundOrders) => orders.map(({ order_code: code }) => code);

  it("menurut status dan umurnya, dari yang paling lama", async () => {
    const found = await search({ status: ["awaiting_payment"], older_than_hours: 24 });
    expect(found).toMatchObject({ matched: 3, remaining: 0 });
    expect(found.orders).toMatchObject([
      { order_code: "KTH-1011", customer: "Lia Kusuma", status: "awaiting_payment", created_hours_ago: 49 },
      { order_code: "KTH-1012", customer: "Bu Ratna", created_hours_ago: 30, goods: expect.stringMatching(/^\d+ \S/), total_idr: expect.any(Number) },
      { order_code: "KTH-1014", customer: "Fajar Nugroho", created_hours_ago: 26 },
    ]);
  });

  it("yang lebih muda dari batasnya tidak ikut", async () => {
    expect(codesOf(await search({ status: ["awaiting_payment"], older_than_hours: 28 }))).toEqual(["KTH-1011", "KTH-1012"]);
  });

  it("menurut sebagian nama pelanggan, tanpa membedakan huruf besar", async () => {
    const found = await search({ customer_name: "ratna" });
    expect(new Set(found.orders.map(({ customer }) => customer))).toEqual(new Set(["Bu Ratna"]));
    expect(found.matched).toBeGreaterThan(1);
  });

  it("tanda % di nama bukan berarti semua nama", async () => {
    expect(await search({ customer_name: "%%" })).toEqual({ orders: [], matched: 0, remaining: 0 });
  });

  it("dipotong sepuluh, dan sisanya bisa diambil", async () => {
    const { results } = await mission({ calls: [call("query_orders", {})] }, { calls: [call("query_orders", { skip: 10 })] });
    const [first, second] = results as FoundOrders[];
    expect(first).toMatchObject({ matched: 15, remaining: 5 });
    expect(second).toMatchObject({ matched: 15, remaining: 0 });
    const codes = [first, second].flatMap((page) => (page ? codesOf(page) : []));
    expect(new Set(codes).size).toBe(15);
    expect(JSON.stringify(first).length).toBeLessThan(2_500);
  });

  it("hanya untuk misi: saat melayani satu pelanggan ditolak", async () => {
    const run = await startRun("Pesanan orang lain apa saja?");
    await work(run, script({ calls: [call("query_orders", {})] }));
    expect(await resultsOf(run)).toEqual([{ tool: "query_orders", code: "POLICY_DENIED" }]);
  });
});

describe("mengecek pembayaran saat misi", () => {
  it("yang ternyata lunas dicatat, dan modelnya disuruh melewatinya", async () => {
    const { results } = await mission({ calls: ["KTH-1011", "KTH-1012"].map((code) => call("check_payment_status", { order_code: code })) });
    expect(results).toMatchObject([
      { order_code: "KTH-1011", payment: "paid", note: expect.stringContaining("lewati pesanan ini") },
      { order_code: "KTH-1012", payment: "pending" },
    ]);
    expect(results[1]).not.toHaveProperty("note");
  });

  it("pesanan yang tidak ada di toko ini disebut begitu", async () => {
    const { results } = await mission({ calls: [call("check_payment_status", { order_code: "KTH-9999" })] });
    expect(results).toMatchObject([{ code: "UNKNOWN_ORDER", message: "Pesanan KTH-9999 tidak ada di toko ini." }]);
  });
});
