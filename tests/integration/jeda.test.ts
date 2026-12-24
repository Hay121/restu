import { asc, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { pauseAgent, resumeAgent } from "@/agent/runtime/control";
import { listConversations } from "@/agent/runtime/conversations";
import { agentRuns, auditLog, messages, orders, tenants } from "@/db/schema";
import { call, freshStore, openingOf, script, send, work } from "./agent-helpers";

const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, setMandate, decide } = freshStore();
const PAUSED = "toko dijeda pemilik";

const pause = () => pauseAgent(storeId());
const resume = () => resumeAgent(storeId());
const search = { calls: [call("search_products", { query: "halimun" })] };
const saveDraft = { calls: [call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] })] };
const readMessages = () => inStore((tx) => tx.select().from(messages).where(eq(messages.sender, "customer")).orderBy(asc(messages.createdAt)));
const activities = async () => (await inStore((tx) => listConversations(tx))).map(({ activity }) => activity);
const drafts = () => inStore((tx) => tx.select().from(orders).where(eq(orders.status, "draft")));
const actions = async () => (await inStore((tx) => tx.select().from(auditLog).orderBy(asc(auditLog.createdAt)))).map(({ action }) => action);

it("run yang sedang dikerjakan berhenti di batas langkah berikutnya, tanpa mengirim apa pun", async () => {
  const run = await startRun("Halimun masih ada?");
  const llm = script(search, async () => {
    await pause();
    expect(await activities()).toEqual(["stopping"]);
    return { calls: [send("Masih ada, Kak.")] };
  });
  await work(run, llm);

  expect(llm.seen).toHaveLength(2);
  expect(await readRun(run)).toMatchObject({ status: "cancelled", error: PAUSED, resultSummary: null });
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
  expect(await readMessages()).toMatchObject([{ runId: null, answeredAt: null }]); // Kembali ke antrean.
  expect(await activities()).toEqual(["idle"]);
});

it("semua kartu yang menunggu ditarik di seluruh toko, dan pelanggannya tidak dikirimi apa pun", async () => {
  await setMandate({ autonomy_level: "dampingi" });
  const [sari, dimas] = [await startRun("Halimun 1"), await startRun("Halimun 1", "Dimas Aryo")];
  await Promise.all([sari, dimas].map((run) => work(run, script(saveDraft))));
  const chatBefore = await readChat();

  await pause();
  expect((await readApprovals()).map(({ status }) => status)).toEqual(["cancelled", "cancelled"]);
  for (const run of [sari, dimas]) expect(await readRun(run)).toMatchObject({ status: "cancelled", error: PAUSED });
  expect(await readChat()).toEqual(chatBefore.map((message) => (message.sender === "customer" ? { ...message, runId: null } : message)));
  await expect(decide({ kind: "approve" })).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
  expect(await drafts()).toEqual([]);
});

it("sesudah dinyalakan, yang belum terjawab dikerjakan dari awal bersama pesan yang datang selama dijeda", async () => {
  const run = await startRun("Halimun masih ada?");
  await work(run, script(search, async () => {
    await pause();
    return { calls: [send("Masih ada, Kak.")] };
  }));
  const { conversationId } = await say("Yang 200 gram ya");
  expect(await tryToStart(conversationId)).toBeNull();

  expect(await resume()).toEqual([conversationId]);
  expect(await activities()).toEqual(["working"]);
  const next = await tryToStart(conversationId);
  if (!next) throw new Error("Run tidak dibuat.");
  const llm = script({ calls: [send("Masih ada, Kak. Yang 200 gram siap.")] });
  await work(next, llm);
  expect(openingOf(llm)).toContain("<pesan_pelanggan>Halimun masih ada?\nYang 200 gram ya</pesan_pelanggan>");
  expect((await readRun(next)).status).toBe("completed");
  expect(await readMessages()).toMatchObject([
    { runId: next.runId, answeredAt: expect.any(Date), attempts: 2 },
    { runId: next.runId, answeredAt: expect.any(Date), attempts: 1 },
  ]);
});

it("pesan yang sudah dibalas tidak dijawab dua kali", async () => {
  const run = await startRun("Halimun masih ada?");
  await work(run, script({ calls: [send("Masih ada, Kak.")] }, async () => {
    await pause();
    return { text: "Pertanyaan stok sudah dijawab." };
  }));
  expect((await readRun(run)).status).toBe("cancelled");
  expect(await readMessages()).toMatchObject([{ runId: run.runId, answeredAt: expect.any(Date) }]);
  expect(await resume()).toEqual([]);
  expect(await activities()).toEqual(["idle"]);
});

it("janji 'kucek dulu' belum dihitung sebagai jawaban bila agennya dihentikan sebelum selesai mengecek", async () => {
  const run = await startRun("Halimun ada? Ongkir ke Tebet berapa?");
  await work(run, script({ calls: [send("Ada, Kak. Ongkirnya kucek dulu ya.")] }, async () => {
    await pause();
    return search;
  }));
  expect((await readRun(run)).status).toBe("cancelled");
  expect(await readMessages()).toMatchObject([{ runId: null, answeredAt: null }]);
  expect(await resume()).toHaveLength(1);
});

it("janji 'kutanyakan dulu' belum dihitung sebagai jawaban", async () => {
  await setMandate({ autonomy_level: "dampingi" });
  const run = await startRun("Halimun 1");
  await work(run, script({ calls: [send("Kutanyakan dulu ya, Kak."), ...saveDraft.calls] }));
  await pause();
  expect(await resume()).toHaveLength(1);
});

it("yang dihentikan tiga kali tidak dicoba sendiri lagi, kecuali pelanggannya menulis lagi", async () => {
  const { conversationId } = await say("Halimun masih ada?");
  for (let round = 0; round < 3; round += 1) {
    const run = await tryToStart(conversationId);
    if (!run) throw new Error("Run tidak dibuat.");
    await pause();
    await work(run, script());
    await resume();
  }
  expect(await activities()).toEqual(["stuck"]);
  expect(await tryToStart(conversationId)).toBeNull();

  await say("Halo?");
  const run = await tryToStart(conversationId);
  if (!run) throw new Error("Run tidak dibuat.");
  const llm = script({ calls: [send("Masih ada, Kak.")] });
  await work(run, llm);
  expect(openingOf(llm)).toContain("<pesan_pelanggan>Halimun masih ada?\nHalo?</pesan_pelanggan>");
  expect(await activities()).toEqual(["idle"]);
});

it("menekan tombolnya dua kali tidak tercatat dua kali", async () => {
  await pause();
  await pause();
  expect(await inStore((tx) => tx.select().from(tenants))).toMatchObject([{ agentPaused: true, resumedAt: null }]);
  await inStore((tx) => tx.update(tenants).set({ pausedReason: "sekring" }));
  await resume();
  await resume();
  expect(await inStore((tx) => tx.select().from(tenants))).toMatchObject([{ agentPaused: false, pausedReason: null, resumedAt: expect.any(Date) }]);
  expect((await actions()).filter((action) => action.startsWith("agent."))).toEqual(["agent.paused", "agent.resumed"]);
});

// Prosesnya bisa mati sesudah tanda jedanya tersimpan, tetapi sebelum kartunya ditarik.
it("kartu yang tertinggal di toko yang dijeda ditarik penyapu, dan menyetujuinya tidak mengerjakan apa-apa", async () => {
  await setMandate({ autonomy_level: "dampingi" });
  const first = await startRun("Halimun 1");
  await work(first, script(saveDraft));
  await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
  expect(await decide({ kind: "approve" })).toMatchObject({ status: "cancelled" });
  expect(await readRun(first)).toMatchObject({ status: "cancelled", error: PAUSED });
  expect(await drafts()).toEqual([]);

  await resume();
  const second = await startRun("Halimun 1", "Dimas Aryo");
  await work(second, script(saveDraft));
  await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
  await withdrawApprovals(storeId());
  expect(await readRun(second)).toMatchObject({ status: "cancelled", error: PAUSED });
});

it("jeda yang datang bersamaan dengan permintaan restu tidak meninggalkan kartu yang menunggu", async () => {
  await setMandate({ autonomy_level: "dampingi" });
  for (const delayMs of [0, 2, 4, 6, 8, 10, 15, 20]) {
    const run = await startRun("Halimun 1");
    const working = work(run, script(saveDraft));
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await Promise.all([working, pause()]);
    await work(run, script()); // Bila jedanya menang, run-nya masih harus ditutup pekerjanya.
    expect((await readRun(run)).status).toBe("cancelled");
    expect((await readApprovals()).filter(({ status }) => status === "pending")).toEqual([]);
    await resume();
    await inStore((tx) => tx.update(messages).set({ attempts: 0 }));
  }
  expect(await inStore((tx) => tx.select().from(agentRuns).where(eq(agentRuns.status, "waiting_approval")))).toEqual([]);
});
