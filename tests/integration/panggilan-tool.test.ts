import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { demoScript } from "@/agent/llm/demo-script";
import { findTool } from "@/agent/tools/registry";
import type { Tool } from "@/agent/tools/tool";
import { conversations, customers, messages, orders, tenants } from "@/db/schema";
import { FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { ProviderError } from "@/integrations/errors";
import { mockPayments } from "@/integrations/payments/mock";
import * as logger from "@/lib/logger";
import { call, freshStore, script, send, work } from "./agent-helpers";

const { inStore, say, startRun, readRun, resultsOf, readChat } = freshStore();

it("langkah tulis sesudah langkah tulis yang gagal tidak dikerjakan", async () => {
  const run = await startRun("Tumbler 1 ya");
  const llm = script({
    calls: [
      call("upsert_draft_order", { items: [{ sku: "KTH-TMB-350", qty: 1 }] }),
      call("search_products", { query: "tumbler" }),
      send("Tumblernya sudah kupesankan!"),
    ],
  }, { calls: [send("Maaf Kak, tumblernya habis.")] });
  await work(run, llm);

  expect(await resultsOf(run)).toEqual([
    { tool: "search_products", code: "ok" },
    { tool: "upsert_draft_order", code: "OUT_OF_STOCK" },
    { tool: "send_customer_message", code: "SKIPPED" },
    { tool: "send_customer_message", code: "ok" },
  ]);
  expect((await readChat()).map(({ body }) => body)).toEqual(["Tumbler 1 ya", "Maaf Kak, tumblernya habis."]);
});

// Model hanya boleh mengulang yang pasti belum dikerjakan.
it.each([
  ["unavailable", "PROVIDER_UNAVAILABLE", true],
  ["rejected", "PROVIDER_REJECTED", false],
  ["uncertain", "PROVIDER_UNCERTAIN", false],
] as const)("layanan luar yang gagal (%s) dijelaskan ke model apa adanya", async (kind, code, retryable) => {
  const logError = vi.spyOn(logger, "logError").mockImplementation(() => {});
  vi.spyOn(mockPayments, "getStatus").mockRejectedValue(new ProviderError("mock", kind, "UJI"));
  const run = await startRun("Sudah kubayar, ya", "Lia Kusuma");
  const llm = script({ calls: [call("check_payment_status", { order_code: "KTH-1011" })] }, { calls: [send("Sebentar ya, Kak.")] });
  await work(run, llm);
  const answer = llm.seen[1]?.messages.at(-1);
  expect(answer?.role === "tool" && answer.results[0]?.output).toMatchObject({ ok: false, error: { code, retryable } });
  expect(logError).toHaveBeenCalledWith("tool gagal", expect.objectContaining({ tool: "check_payment_status" }), expect.any(ProviderError));
});

it("argumen salah dan tool karangan dijawab satu hasil per panggilan", async () => {
  const run = await startRun("Halo");
  const llm = script({ calls: [call("search_products", { query: 5 }), call("hapus_toko")] }, { calls: [send("Halo Kak!")] });
  await work(run, llm);

  expect(await resultsOf(run)).toEqual(
    expect.arrayContaining([
      { tool: "search_products", code: "INVALID_ARGS" },
      { tool: "hapus_toko", code: "UNKNOWN_TOOL" },
    ]),
  );
  const toolMessage = llm.seen[1]?.messages.find((message) => message.role === "tool");
  expect(toolMessage?.results.map(({ toolName }) => toolName)).toEqual(["search_products", "hapus_toko"]);
  expect((await readRun(run)).status).toBe("completed");
});

it("pencarian yang terpotong memberi tahu model bahwa mungkin masih ada yang lain", async () => {
  const run = await startRun("Ada kopi apa saja?");
  const llm = script({ calls: [call("search_products", { query: "kopi" }), call("search_products", { query: "halimun" })] }, { calls: [send("Banyak, Kak!")] });
  await work(run, llm);

  const toolMessage = llm.seen[1]?.messages.find((message) => message.role === "tool");
  const [many, one] = toolMessage?.results.map(({ output }) => JSON.stringify(output)) ?? [];
  expect(many).toContain("Mungkin masih ada yang lain");
  expect(one).toContain("KTH-HLM-200");
  expect(one).not.toContain("Mungkin masih ada");
});

it("menolak nominal dan tautan karangan, lalu agen bisa memperbaikinya", async () => {
  const run = await startRun("Halimun berapa?");
  await work(run, script(
    { calls: [send("Rp10.000 saja, bayar di bit.ly/kopi")] },
    { calls: [call("get_customer_context", { harga_idr: 10_000 })] }, // Angka tulisan model sendiri tidak dianggap dari server.
    { calls: [send("Khusus Kakak Rp10.000")] },
    { text: "Sudah kubalas." }, // Belum: keduanya ditolak, jadi agen diingatkan.
    { calls: [call("search_products", { query: "halimun" })] },
    { calls: [send("Rp85.000, Kak.")] },
  ));
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["POLICY_DENIED", "ok", "POLICY_DENIED", "ok", "ok"]);
  expect((await readChat()).map(({ body }) => body)).toEqual(["Halimun berapa?", "Rp85.000, Kak."]);
  // Pemilik melihatnya di Jejak sebagai larangan aturan, bukan sebagai gangguan.
  expect((await readRun(run)).steps.find((step) => step.type === "policy")).toMatchObject({ payload: { kind: "DENY", ruleId: "PESAN-KELUAR", reason: expect.stringContaining("Jangan menulis tautan") } });
});

it("tagihan yang sudah diganti dilaporkan kedaluwarsa, dan tautannya tidak bisa dikirim lagi", async () => {
  await work(await startRun(FIRST_SCENARIO.text), demoScript);
  await work(await startRun(FIRST_SCENARIO.text), demoScript); // KTH-1017 menggantikan KTH-1016.
  const run = await startRun("Yang mana yang sudah kubayar?");
  const calls = ["KTH-1016", "KTH-1017", "KTH-1007"].map((code) => call("check_payment_status", { order_code: code }));
  const oldLink = send("Ini, Kak.", { payment_link_for: "KTH-1016" });
  await work(run, script({ calls }, { calls: [oldLink] }, { calls: [send("Sebentar ya, Kak.")] }));
  expect(await resultsOf(run)).toContainEqual({ tool: "send_customer_message", code: "NO_OPEN_BILL" });

  const answers = (await readRun(run)).steps.flatMap((step) =>
    step.type === "tool_result" && step.toolName === "check_payment_status" && step.payload.ok ? [step.payload.data] : [],
  );
  expect(answers).toHaveLength(3);
  expect(answers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ order_code: "KTH-1016", payment: "expired" }),
      expect.objectContaining({ order_code: "KTH-1017", payment: "pending" }),
      expect.objectContaining({ order_code: "KTH-1007", payment: "paid" }),
    ]),
  );
});

it("mengingatkan agen yang lupa membalas, sekali untuk tiap pertanyaan", async () => {
  const run = await startRun("Halo");
  const llm = script(
    { text: "Halo juga Kak!" },
    async () => {
      await say("Halimun ada?");
      return { calls: [send("Halo Kak!")] };
    },
    { text: "Halimun ada." },
    { calls: [send("Ada, Kak.")] },
  );
  await work(run, llm);
  for (const turn of [1, 3]) expect(JSON.stringify(llm.seen[turn]?.messages.at(-1))).toContain("Kamu belum membalas pelanggan");
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "customer", "agent", "agent"]);
});

it("menerima keputusan agen untuk tidak membalas sesudah diingatkan", async () => {
  const run = await startRun("ok");
  const llm = script({ text: "Tidak perlu dibalas." }, { text: "Pelanggan hanya mengiyakan." });
  await work(run, llm);
  expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "Pelanggan hanya mengiyakan." });
  expect(llm.seen).toHaveLength(2);
});

it("tidak mengirim balasan yang sama dua kali berturut-turut", async () => {
  const greeting = send("Halo Kak!");
  await work(await startRun("Halo"), script({ calls: [greeting, greeting, greeting] }, { calls: [greeting] }));
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);

  // Pelanggan yang menyapa lagi tetap dijawab, walau kalimatnya sama.
  await work(await startRun("Halo lagi"), script({ calls: [greeting] }));
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "customer", "agent"]);
});

it("draf dan balasan yang kembar tidak menggandakan apa pun, dan langkah sesudahnya tetap dikerjakan", async () => {
  const run = await startRun(FIRST_SCENARIO.text);
  await work(run, {
    async generate(request) {
      const turn = await demoScript.generate(request);
      const isDoubled = (name: string) => ["upsert_draft_order", "send_customer_message"].includes(name);
      const toolCalls = turn.toolCalls.flatMap((one) => (isDoubled(one.name) ? [one, { ...one, id: `${one.id}-lagi` }] : [one]));
      return { ...turn, toolCalls, raw: null };
    },
  });
  expect((await readRun(run)).status).toBe("completed");
  expect((await resultsOf(run)).filter(({ code }) => code !== "ok")).toEqual([]);
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
  expect(await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1017")))).toEqual([]);
});

it.each([
  ["menjeda agen", "toko dijeda pemilik", () => inStore((tx) => tx.update(tenants).set({ agentPaused: true }))],
  ["mengambil alih percakapan", "percakapan diambil alih pemilik", () => inStore((tx) => tx.update(conversations).set({ status: "human" }))],
  ["memblokir pelanggannya", "pelanggannya diblokir pemilik", () => inStore((tx) => tx.update(customers).set({ isBlocked: true }))],
])("berhenti begitu pemilik %s, tanpa mengerjakan panggilan yang tersisa", async (_case, error, stop) => {
  const run = await startRun("Halo");
  await work(run, script(async () => {
    await stop();
    return { calls: [send("Halo Kak!")] };
  }));
  expect(await readRun(run)).toMatchObject({ status: "cancelled", error });
  expect(await readChat()).toHaveLength(1);
});

it("pelanggan yang diblokir di tengah run tidak dikirimi pesan maaf, dan pertanyaannya belum dianggap terjawab", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const run = await startRun("Halo");
  await work(run, script(async () => {
    await inStore((tx) => tx.update(customers).set({ isBlocked: true }));
    throw new Error("gangguan");
  }));
  expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "pelanggannya diblokir pemilik" });
  expect(await inStore((tx) => tx.select({ runId: messages.runId, answeredAt: messages.answeredAt }).from(messages))).toEqual([{ runId: null, answeredAt: null }]);
});

// Blokirnya jatuh tepat di antara pemeriksaan keadaan dan pengiriman.
it("balasan untuk pelanggan yang baru saja diblokir ditolak mesin kebijakan", async () => {
  const tool = findTool("send_customer_message") as Required<Tool>;
  const { load } = tool;
  vi.spyOn(tool, "load").mockImplementationOnce(async (tx, ...rest) => {
    await inStore((other) => other.update(customers).set({ isBlocked: true }));
    return load(tx, ...rest);
  });
  const run = await startRun("Halo");
  await work(run, script({ calls: [send("Halo Kak!")] }));
  expect(await resultsOf(run)).toEqual([{ tool: "send_customer_message", code: "POLICY_DENIED" }]);
  expect(await readRun(run)).toMatchObject({ status: "cancelled" });
  expect(await readChat()).toHaveLength(1);
});

it("cek pembayaran menandai lunas pesanan yang menurut penyedia sudah dibayar", async () => {
  const run = await startRun("Sudah kubayar ya", "Lia Kusuma");
  await work(run, script({ calls: [call("check_payment_status", { order_code: "KTH-1011" })] }, { calls: [send("Sudah masuk, Kak.")] }));
  const [order] = await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1011")));
  expect(order?.status).toBe("paid");
});

it("cold brew hanya ditawari kurir instan", async () => {
  const run = await startRun("Cold brew 1 ke 16680");
  const rates = call("check_shipping_rates", { items: [{ sku: "KTH-CBR-1L", qty: 1 }], postal_code: "16680" });
  await work(run, script({ calls: [rates] }, { calls: [send("Bisa, Kak.")] }));
  const answer = (await readRun(run)).steps.find((step) => step.type === "tool_result");
  expect(answer?.payload).toMatchObject({ ok: true, data: { options: [{ service: "instan" }] } });
});
