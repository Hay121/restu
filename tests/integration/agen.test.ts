import { setTimeout } from "node:timers/promises";
import { count, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient, LlmRequest } from "@/agent/llm/client";
import { demoScript } from "@/agent/llm/demo-script";
import { advance } from "@/agent/runtime/advance";
import { finish } from "@/agent/runtime/finish";
import { appendStep, listSteps, openCalls, type RunRef } from "@/agent/runtime/history";
import { acquireLock, releaseLock } from "@/agent/runtime/locks";
import { agentRuns, auditLog, conversations, customers, messages, orders, payments, products, shippingQuotes, tenants } from "@/db/schema";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { mockPayments } from "@/integrations/payments/mock";
import { mockShipping } from "@/integrations/shipping/mock";
import { call, freshStore, script, send, turnsIn, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, say, startRun, tryToStart, readRun, resultsOf, readChat } = freshStore();

const expireLock = ({ runId }: RunRef) => owner`update agent_runs set locked_until = now() - interval '1 second' where id = ${runId}`;

describe("skenario 1", () => {
  it("berjalan dari pesan pelanggan sampai tautan bayar terkirim", async () => {
    const createLink = vi.spyOn(mockPayments, "createLink");
    const run = await startRun(FIRST_SCENARIO.text);
    await work(run, demoScript);

    const { order, bills, halimun } = await inStore(async (tx) => ({
      order: (await tx.select().from(orders).where(eq(orders.code, "KTH-1016")))[0],
      bills: await tx.select().from(payments).where(eq(payments.status, "pending")),
      halimun: (await tx.select().from(products).where(eq(products.sku, "KTH-HLM-200")))[0],
    }));
    const payment = bills.find((bill) => bill.orderId === order?.id);
    expect(order).toMatchObject({ status: "awaiting_payment", totalIdr: 204_000, shippingCostIdr: 12_000 });
    expect(order?.shipping).toMatchObject({ recipient: "Sari Wulandari", address: { street: "Jl. Contoh No. 7", postalCode: "12810" } });
    expect(payment).toMatchObject({ provider: "mock", amountIdr: 204_000 });
    expect(createLink.mock.calls[0]?.[0].idemKey).toBe(`${order?.id}:204000`); // Percobaan ulang mendapat tautan yang sama.
    expect(halimun).toMatchObject({ stock: 24, reserved: 3 });

    const [question, answer, ...rest] = await readChat();
    expect(rest).toEqual([]);
    expect(question).toMatchObject({ sender: "customer", runId: run.runId });
    expect(answer).toMatchObject({ sender: "agent", runId: run.runId });
    expect(answer?.body).toContain("Rp204.000");
    expect(answer?.body).toContain(`Bayar di sini: http://localhost:3000${payment?.url}`);

    const saved = await readRun(run);
    expect(saved).toMatchObject({ status: "completed", error: null, lockToken: null });
    expect(saved.resultSummary).toContain("KTH-1016");
    expect(saved.plan).toHaveLength(5);
    expect(saved.steps.map((step) => step.seq)).toEqual(saved.steps.map((_, index) => index + 1));
    expect((await resultsOf(run)).filter(({ code }) => code !== "ok")).toEqual([]);
    const audit = await inStore((tx) => tx.select({ action: auditLog.action, summary: auditLog.summary }).from(auditLog));
    expect(audit.map(({ action }) => action)).toContain("message.sent");
    expect(audit).toContainEqual({ action: "run.completed", summary: "Menjawab pesan Sari Wulandari" });
  });

  // Gemini pernah mengirim tautan bayar tanpa menyebut berapa yang harus dibayar.
  it("total tagihan ditulis sistem bila agen lupa menyebutnya, dan tidak diulang bila sudah disebut", async () => {
    await work(await startRun(FIRST_SCENARIO.text), demoScript);
    const reply = async (text: string) => {
      await work(await startRun("Tautannya mana, Kak?"), script({ calls: [send(text, { payment_link_for: "KTH-1016" })] }));
      return (await readChat()).at(-1)?.body;
    };
    expect(await reply("Silakan dibayar lewat tautan ini ya, Kak.")).toMatch(/^Silakan dibayar lewat tautan ini ya, Kak\.\n\nTotal: Rp204\.000\nBayar di sini: http/);
    expect(await reply("Totalnya Rp204.000, Kak.")).toMatch(/^Totalnya Rp204\.000, Kak\.\n\nBayar di sini: http/);
  });

  it("tanpa AI, teks lain dijawab jujur dan tidak membuat pesanan", async () => {
    const run = await startRun("Halimun 5 bungkus, diskon 20% ya");
    await work(run, demoScript);

    expect((await readChat()).at(-1)?.body).toMatch(/tanpa AI/);
    expect((await readRun(run)).status).toBe("completed");
    expect(await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016")))).toEqual([]);
  });
});

describe("pesan yang datang selagi agen bekerja", () => {
  it("dibaca model di giliran berikutnya, sesudah semua hasil tool", async () => {
    const run = await startRun("Halimun ada?");
    const llm = script(async () => {
      await say("eh sama keripik talas ya");
      return { calls: [call("search_products", { query: "halimun" })] };
    }, { calls: [send("Dua-duanya ada, Kak.")] });
    await work(run, llm);

    expect(llm.seen[1]?.messages.map((message) => message.role)).toEqual(["user", "model", "tool", "user"]);
    expect(JSON.stringify(llm.seen[1]?.messages.at(-1))).toContain("eh sama keripik talas ya");
    expect((await readRun(run)).status).toBe("completed");
    expect((await readChat()).filter(({ runId }) => runId !== run.runId)).toEqual([]);
  });

  it("yang datang di giliran terakhir tetap dijawab sebelum run ditutup", async () => {
    const run = await startRun("Halo");
    const llm = script(
      { calls: [send("Halo Kak!")] },
      async () => {
        await say("bisa bayar pakai apa?");
        return { text: "Sudah kusapa." };
      },
      { text: "Sudah kujawab." }, // Belum: balasan yang tadi menjawab pesan sebelumnya, jadi agen diingatkan.
      { calls: [send("Lewat tautan bayar, Kak.")] },
    );
    await work(run, llm);

    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "customer", "agent"]);
    expect((await readRun(run)).status).toBe("completed");
  });

  it("yang sedang disimpan tepat saat run ditutup ditunggu dulu, lalu dijawab", async () => {
    const run = await startRun("Halo");
    const lock = await acquireLock(run);
    if (!lock) throw new Error("Kuncinya tidak didapat.");

    const written = Promise.withResolvers<void>();
    const mayCommit = Promise.withResolvers<void>();
    const incoming = inStore(async (tx) => {
      const [sari] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Sari Wulandari"));
      await receiveCustomerMessage(tx, { tenantId: run.tenantId, customerId: sari?.id ?? "", text: "Sama keripik ya" });
      written.resolve();
      await mayCommit.promise;
    });
    await written.promise;
    const closing = finish(lock, { status: "completed", note: "" });
    await Promise.race([closing, setTimeout(200)]); // Tanpa kunci percakapan, run-nya sudah telanjur ditutup di sini.
    mayCommit.resolve();
    await incoming;

    expect(await closing).toBe(false);
    expect((await readRun(run)).status).toBe("running");
  });

  it("tidak membuat run kedua", async () => {
    const { conversationId } = await say("Halo");
    const starts = await Promise.all([tryToStart(conversationId), tryToStart(conversationId)]);
    expect(starts[0]?.runId).toBe(starts[1]?.runId);
    expect(await inStore((tx) => tx.select({ id: agentRuns.id }).from(agentRuns))).toHaveLength(1);
  });
});

describe("agen tidak mulai", () => {
  it.each([
    ["agen dijeda", () => inStore((tx) => tx.update(tenants).set({ agentPaused: true }))],
    ["percakapan diambil alih", () => inStore((tx) => tx.update(conversations).set({ status: "human" }))],
    ["pelanggan diblokir", () => inStore((tx) => tx.update(customers).set({ isBlocked: true }))],
    ["tidak ada pesan baru", () => inStore((tx) => tx.delete(messages))],
  ])("bila %s", async (_case, prepare) => {
    const { conversationId } = await say("Halo");
    await prepare();
    expect(await tryToStart(conversationId)).toBeNull();
  });
});

it("draf yang ditinggal dilepas saat run berikutnya di toko itu dimulai", async () => {
  const items = [{ sku: "KTH-HLM-200", qty: 2 }];
  await work(await startRun("Halimun 2"), script({ calls: [call("upsert_draft_order", { items })] }, { calls: [send("Sudah kucatat.")] }));
  await inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(orders.status, "draft")));
  await startRun("Halo", "Yoga Pratama");
  expect(await inStore((tx) => tx.select().from(orders).where(eq(orders.status, "draft")))).toEqual([]);
});

describe("run yang gagal", () => {
  const failing = (error: Error): LlmClient => ({
    async generate() {
      throw error;
    },
  });

  it.each([
    ["semua model rusak", new LlmUnavailableError("utama: 404", "broken"), "model AI sedang tidak tersedia"],
    ["semua model terus penuh", new LlmUnavailableError("utama: 429", "busy"), "model AI sedang tidak tersedia"],
    ["jatah harian habis", new LlmUnavailableError("utama: habis", "out_of_quota"), "jatah AI hari ini sudah habis"],
    ["ada galat tak terduga", new Error("riwayat tidak sah"), "ada gangguan di sistem"],
  ])("mengabari pelanggan dan tidak memacetkan percakapan bila %s", async (_case, error, note) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const first = await startRun("Halo");
    await say("halo?");
    await work(first, failing(error));

    expect(await readRun(first)).toMatchObject({ status: "failed", error: note, lockToken: null });
    const chat = await readChat();
    expect(chat.map(({ sender }) => sender)).toEqual(["customer", "customer", "system"]);
    expect(chat.filter(({ runId }) => runId !== first.runId)).toEqual([]);

    const second = await startRun("Coba lagi ya");
    expect(second.runId).not.toBe(first.runId);
    await work(second, script({ calls: [send("Siap, Kak.")] }));
    expect((await readRun(second)).status).toBe("completed");
  });

  it("menunggu lalu mencoba lagi saat semua model sedang penuh", async () => {
    const run = await startRun("Halo");
    const llm = script({ calls: [send("Halo Kak!")] });
    let refusals = 2;
    let secondsLeft = 0;
    await work(run, {
      async generate(request) {
        if (refusals-- > 0) {
          await owner`update agent_runs set locked_until = now() + interval '5 seconds' where id = ${run.runId}`;
          throw new LlmUnavailableError("utama: 429", "busy");
        }
        secondsLeft ||= (((await readRun(run)).lockedUntil?.getTime() ?? 0) - Date.now()) / 1_000;
        return llm.generate(request);
      },
    });
    expect(secondsLeft).toBeGreaterThan(60); // Kuncinya diperpanjang selama menunggu, jadi tidak direbut pekerja lain.
    expect((await readRun(run)).status).toBe("completed");
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
  });

  // Batas laju Google dihitung per menit sejak panggilannya, jadi waktu yang habis untuk mencoba semua cadangan ikut mengurangi jedanya.
  it("tidak menunggu lagi bila mencoba semua modelnya saja sudah selama jedanya", async () => {
    const run = await startRun("Halo");
    const llm = script({ calls: [send("Halo Kak!")] });
    let failedAt = 0;
    let waitedMs = 0;
    await advance(run, {
      llm: {
        async generate(request) {
          if (failedAt > 0) {
            waitedMs ||= Date.now() - failedAt;
            return llm.generate(request);
          }
          await setTimeout(1_500);
          failedAt = Date.now();
          throw new LlmUnavailableError("utama: 429; cadangan: terlalu lama", "busy");
        },
      },
      deadline: Date.now() + 20_000,
      busyWaitMs: 1_500,
    });
    expect((await readRun(run)).status).toBe("completed");
    expect(waitedMs).toBeLessThan(1_000);
  });

  it.each([
    ["jatah hariannya habis", "out_of_quota", 10],
    ["modelnya rusak", "broken", 10],
    ["waktunya tidak cukup lagi", "busy", 60_000],
  ] as const)("tidak menunggu bila %s", async (_case, reason, busyWaitMs) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const llm = failing(new LlmUnavailableError("utama gagal", reason));
    const generate = vi.spyOn(llm, "generate");
    const run = await startRun("Halo");
    await advance(run, { llm, deadline: Date.now() + 5_000, busyWaitMs });
    expect(generate).toHaveBeenCalledTimes(1);
    expect((await readRun(run)).status).toBe("failed");
  });

  // Yang hilang hanya ringkasan untuk pemilik. Naskahnya mengirim tautan di giliran ke-4 dan merapikan rencana di giliran ke-5.
  it.each([5, 6])("tidak meminta maaf ke pelanggan yang sudah memegang tautan bayar (model gagal di giliran ke-%i)", async (deadTurn) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await startRun(FIRST_SCENARIO.text);
    const generate = vi.fn((request: LlmRequest) =>
      turnsIn(request) + 1 < deadTurn ? demoScript.generate(request) : Promise.reject(new LlmUnavailableError("utama: 429", "busy")),
    );
    await work(run, { generate });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringContaining("tidak sempat ditulis") });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
    expect(generate).toHaveBeenCalledTimes(deadTurn); // Tidak menunggu model yang penuh hanya demi ringkasan.
    const logged = JSON.stringify(log.mock.calls); // Tanpa ini, sebab kegagalannya tidak ada di mana pun.
    for (const part of ["ringkasan run tidak tertulis", run.runId, "utama: 429"]) expect(logged).toContain(part);
  });

  it.each([
    ["sambil mencari", [send("Sebentar ya Kak, kucek dulu."), call("search_products", { query: "halimun" })]],
    ["tanpa mencari", [send("Sebentar ya Kak, kucek dulu.")]],
  ])("tetap mengabari pelanggan yang baru dijanjikan jawaban %s", async (_case, calls) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await startRun("Halimun ada?");
    const promise = script({ calls });
    await work(run, {
      generate: (request) => (turnsIn(request) === 0 ? promise.generate(request) : Promise.reject(new LlmUnavailableError("utama: 404", "broken"))),
    });
    expect((await readRun(run)).status).toBe("failed");
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "system"]);
  });

  it.each([
    ["bersama tautan bayarnya", 4],
    ["sesudah tautan bayarnya terkirim", 5],
  ])("tetap mengabari pelanggan bila agen masih mencari sesuatu %s", async (_case, searchTurn) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await startRun(FIRST_SCENARIO.text);
    await work(run, {
      async generate(request) {
        const turn = turnsIn(request) + 1;
        if (turn > searchTurn) throw new LlmUnavailableError("utama: 404", "broken");
        const answer = await demoScript.generate(request);
        const search = { id: "cari", ...call("search_products", { query: "drip bag" }) };
        return turn < searchTurn ? answer : { ...answer, toolCalls: [search, ...answer.toolCalls] };
      },
    });
    expect((await readRun(run)).status).toBe("failed");
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "system"]);
  });

  it("tetap mengabari pelanggan yang bertanya lagi sesudah tautan bayarnya terkirim", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await startRun(FIRST_SCENARIO.text);
    await work(run, {
      async generate(request) {
        const turn = turnsIn(request) + 1;
        if (turn > 5) throw new LlmUnavailableError("utama: 404", "broken");
        if (turn === 5) await say("Bisa sampai besok, Kak?");
        return demoScript.generate(request);
      },
    });
    expect((await readRun(run)).status).toBe("failed");
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "customer", "system"]);
  });

  it("tidak meminta maaf bila sesudah tautan bayarnya terkirim agen hanya mengulang rencananya", async () => {
    const run = await startRun(FIRST_SCENARIO.text);
    const steps = [{ title: "Kirim tautan bayar", status: "done" }, { title: "Tulis ringkasan", status: "in_progress" }];
    const stuck = script(...Array.from({ length: 16 }, () => ({ calls: [call("update_plan", { steps })] })));
    await work(run, { generate: (request) => (turnsIn(request) < 4 ? demoScript : stuck).generate(request) });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringContaining("tidak sempat ditulis") });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
  });

  // Menutup langkah terakhir butuh satu giliran lagi, dan Gemini hampir selalu melewatkannya.
  it("menutup langkah terakhir yang ditinggal agen sesudah semuanya berhasil", async () => {
    const run = await startRun("Halo");
    const plan = (last: string) => call("update_plan", { steps: [{ title: "Baca pesannya", status: "done" }, { title: "Balas pelanggan", status: last }] });
    await work(run, script({ calls: [plan("in_progress"), send("Halo Kak!")] }, { text: "Sudah dibalas." }));
    expect(await readRun(run)).toMatchObject({ status: "completed", plan: [{ status: "done" }, { title: "Balas pelanggan", status: "done" }] });
  });

  it("langsung mencoba lagi bila jawaban modelnya rusak, tanpa menunggu lama", async () => {
    const run = await startRun("Halo");
    const llm = script({ calls: [send("Halo Kak!")] });
    let badAnswers = 2;
    await advance(run, {
      llm: { generate: (request) => (badAnswers-- > 0 ? Promise.reject(new LlmUnavailableError("utama: rusak", "bad_answer")) : llm.generate(request)) },
      deadline: Date.now() + 20_000,
      busyWaitMs: 60_000,
    });
    expect((await readRun(run)).status).toBe("completed");
  });

  // Yang berlaku keputusan pemilik: pelanggan sekarang dilayani olehnya, jadi tidak perlu pesan maaf dari sistem.
  it.each([
    ["menjeda agen", "dijeda", () => inStore((tx) => tx.update(tenants).set({ agentPaused: true }))],
    ["mengambil alih percakapan", "percakapannya diambil alih", () => inStore((tx) => tx.update(conversations).set({ status: "human" }))],
  ])("tidak meminta maaf bila pemilik %s selagi model dipanggil", async (_case, error, stop) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await startRun("Halo");
    await work(run, {
      async generate() {
        await stop();
        throw new LlmUnavailableError("utama: habis", "out_of_quota");
      },
    });
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
  });

  // Jatah AI bisa habis tepat di antara membuat tagihan dan mengirim tautannya.
  it("sesudah tagihan dibuat tidak menyandera pesanan: run berikutnya mengirim tautan yang sama", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await work(await startRun(FIRST_SCENARIO.text), {
      async generate(request) {
        if (JSON.stringify(request.messages).includes("pay_before")) throw new LlmUnavailableError("utama: habis", "out_of_quota");
        const turn = await demoScript.generate(request);
        return { ...turn, toolCalls: turn.toolCalls.filter(({ name }) => name !== "send_customer_message") };
      },
    });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "system"]);

    const second = await startRun("Jadi gimana, Kak?");
    const llm = script(
      { calls: [call("create_payment_link", { order_code: "KTH-1016" })] },
      { calls: [send("Totalnya Rp204.000. Ini tautannya, Kak.", { payment_link_for: "KTH-1016" })] },
    );
    await work(second, llm);

    const opening = JSON.stringify(llm.seen[0]?.messages);
    expect(opening).toMatch(/KTH-1016.*awaiting_payment/);
    expect(opening.split("Jadi gimana, Kak?")).toHaveLength(2); // Pesan yang baru tidak diulang di riwayat chat.
    expect(JSON.stringify(llm.seen[1]?.messages)).toContain("sudah ditagih dan menunggu dibayar");
    expect((await readChat()).at(-1)?.body).toMatch(/Bayar di sini: http:\/\/localhost:3000\/bayar\/mock-/);
    const [bills] = await inStore((tx) =>
      tx.select({ total: count() }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1016")),
    );
    expect(bills?.total).toBe(1);
  });

  it.each([
    ["mengulang langkah yang sama", (turn: number) => ({ calls: [call("search_products", { query: "halimun", reason: `Alasan ${turn}` })] }), /diulang 3 kali/, 3],
    ["terus salah mengisi argumen", (turn: number) => ({ calls: [call("search_products", { salah: turn })] }), /argumen/, 3],
    ["tidak pernah selesai", (turn: number) => ({ calls: [call("search_products", { query: `kopi ${turn}` })] }), /16 giliran/, 16],
  ])("menghentikan agen yang %s", async (_case, turn, reason, turns) => {
    const run = await startRun("Halo");
    const llm = script(...Array.from({ length: 20 }, (_, index) => turn(index)));
    await work(run, llm);
    expect(await readRun(run)).toMatchObject({ status: "failed", error: expect.stringMatching(reason) });
    expect(llm.seen).toHaveLength(turns);
  });
});

describe("proses yang mati di tengah jalan", () => {
  // Pekerja pertama berhenti selamanya di giliran ke-n, seperti proses yang dibunuh: tidak ada yang melepas kuncinya.
  it.each([1, 2, 3, 4, 5, 6])("dilanjutkan pekerja lain dari giliran model ke-%i tanpa efek ganda", async (deadTurn) => {
    const run = await startRun(FIRST_SCENARIO.text);
    let wakeUp = () => {};
    let died = () => {};
    const death = new Promise<void>((resolve) => (died = resolve));
    const frozen: LlmClient = {
      async generate(request) {
        if (turnsIn(request) + 1 === deadTurn) {
          died();
          await new Promise<void>((resolve) => (wakeUp = resolve));
        }
        return demoScript.generate(request);
      },
    };
    const zombie = work(run, frozen);
    await Promise.race([death, zombie]); // zombie: run yang selesai terlalu dini menggagalkan tes, bukan menggantungnya.

    await work(run, demoScript);
    expect((await readRun(run)).status).toBe("running"); // Kuncinya masih hidup, jadi pekerja kedua mundur.

    await expireLock(run);
    await work(run, demoScript);
    wakeUp();
    await zombie;

    const saved = await readRun(run);
    expect(saved.status).toBe("completed");
    expect(saved.steps.filter((step) => step.type === "model")).toHaveLength(6);
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
    const [halimun] = await inStore((tx) => tx.select().from(products).where(eq(products.sku, "KTH-HLM-200")));
    expect(halimun?.reserved).toBe(3);
  });

  it("mengulang panggilan ke layanan luar yang terputus, dan hanya menyimpan satu hasil", async () => {
    const run = await startRun(FIRST_SCENARIO.text);
    let wakeUp = () => {};
    let died = () => {};
    const death = new Promise<void>((resolve) => (died = resolve));
    const { getRates } = mockShipping;
    vi.spyOn(mockShipping, "getRates").mockImplementationOnce(async (request) => {
      died();
      await new Promise<void>((resolve) => (wakeUp = resolve));
      return getRates(request);
    });
    const zombie = work(run, demoScript);
    await Promise.race([death, zombie]); // zombie: run yang selesai terlalu dini menggagalkan tes, bukan menggantungnya.
    expect((await readRun(run)).steps.at(-1)).toMatchObject({ type: "policy", toolName: "check_shipping_rates" }); // ADR 0004.
    await expireLock(run);
    await work(run, demoScript);
    wakeUp();
    await zombie;

    expect((await readRun(run)).status).toBe("completed");
    expect((await resultsOf(run)).filter(({ tool }) => tool === "check_shipping_rates")).toEqual([{ tool: "check_shipping_rates", code: "ok" }]);
  });

  it("dua pekerja bersamaan tidak mengerjakan run yang sama dua kali", async () => {
    const run = await startRun(FIRST_SCENARIO.text);
    await Promise.all([work(run, demoScript), work(run, demoScript), work(run, demoScript)]);
    const saved = await readRun(run);
    expect(saved.status).toBe("completed");
    expect(saved.steps.filter((step) => step.type === "model")).toHaveLength(6);
    expect(await readChat()).toHaveLength(2);
  });

  it("pekerja lama tidak bisa melepas kunci atau menutup run milik pekerja baru", async () => {
    const run = await startRun("Halo");
    const old = await acquireLock(run);
    await expireLock(run);
    const current = await acquireLock(run);
    if (!old || !current) throw new Error("Kunci tidak didapat.");

    await releaseLock(old);
    await expect(finish(old, { status: "failed", note: "uji" })).rejects.toThrow("pekerja lain");
    expect(await readRun(run)).toMatchObject({ status: "running", lockToken: current.token });

    await say("satu lagi");
    expect(await finish(current, { status: "completed", note: "" })).toBe(false); // Masih ada yang belum dibaca.
    await finish(current, { status: "failed", note: "uji" });
    expect((await readChat()).filter(({ runId }) => runId !== run.runId)).toEqual([]);
    expect(await acquireLock(run)).toBeNull(); // Run yang sudah selesai tidak dikerjakan lagi.
  });

  it("panggilan yang hasilnya sudah tersimpan tidak mengubah data lagi", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await startRun(FIRST_SCENARIO.text);
    const { getRates } = mockShipping;
    const error = { code: "UJI", message: "", retryable: false };
    vi.spyOn(mockShipping, "getRates").mockImplementation(async (request) => {
      await inStore(async (tx) => {
        const [open] = openCalls(await listSteps(tx, run.runId));
        if (open) await appendStep(tx, run, { type: "tool_result", callId: open.id, toolName: open.name, payload: { ok: false, error }, durationMs: 0 });
      });
      return getRates(request);
    });
    const countQuotes = async () => (await inStore((tx) => tx.select().from(shippingQuotes))).length;
    const before = await countQuotes();
    await work(run, demoScript);
    expect(await countQuotes()).toBe(before);
  });

  it("berhenti saat waktunya habis tanpa menutup run, lalu bisa dilanjutkan", async () => {
    const run = await startRun("Halo");
    await advance(run, { llm: demoScript, deadline: Date.now() });
    expect(await readRun(run)).toMatchObject({ status: "running", lockToken: null });
    await work(run, script({ calls: [send("Halo Kak!")] }));
    expect((await readRun(run)).status).toBe("completed");
  });
});
