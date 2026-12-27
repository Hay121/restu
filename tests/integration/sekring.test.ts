import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { readMandate } from "@/agent/mandate/view";
import { pauseAgent, resumeAgent } from "@/agent/runtime/control";
import type { Mandate } from "@/agent/policy/mandate";
import { readStage } from "@/agent/trace/stage";
import { agentRuns, auditLog, conversations, messages, orders, tenants } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { addHours, addMinutes, startOfDay } from "@/lib/time";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, resultsOf, setMandate, decide } = freshStore();
const BLOWN = "sekring putus";

// Batas sekringnya diperkecil, supaya putus sesudah satu atau dua aksi.
const limit = (breaker: Partial<Mandate["breaker"]>, change: Partial<Mandate> = {}) =>
  setMandate({ ...change, breaker: { ...DEFAULT_MANDATE.breaker, ...breaker } });
const readStore = async () => (await inStore((tx) => tx.select().from(tenants)))[0];
const auditOf = (action: string) => inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, action)).orderBy(asc(auditLog.id)));
const agentTexts = async () => (await readChat()).filter(({ sender }) => sender === "agent").map(({ body }) => body);
const lastRule = async (run: Awaited<ReturnType<typeof startRun>>) => {
  const step = (await readRun(run)).steps.findLast(({ type }) => type === "policy");
  return step?.type === "policy" ? step.payload : null;
};

describe("saat sekringnya putus", () => {
  it("pesan yang melewati batas tidak terkirim, Restu berhenti di seluruh toko, dan alasannya sampai ke pemilik", async () => {
    await limit({ agent_messages_per_conversation_per_hour: 2 });
    const run = await startRun("Halimun masih ada?");
    const llm = script({ calls: [send("Satu")] }, { calls: [send("Dua")] }, { calls: [send("Tiga")] });
    await work(run, llm);

    expect(await agentTexts()).toEqual(["Satu", "Dua"]);
    expect(await resultsOf(run)).toMatchObject([{ code: "ok" }, { code: "ok" }, { code: "POLICY_DENIED" }]);
    expect(llm.seen).toHaveLength(3); // Model tidak ditanya lagi sesudahnya.
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: BLOWN });

    const reason = "Restu sudah mengirim 2 pesan ke satu pelanggan dalam satu jam.";
    expect(await lastRule(run)).toMatchObject({ kind: "DENY", ruleId: "BRK-MSG", reason });
    expect(await readStore()).toMatchObject({ agentPaused: true, pausedReason: reason });
    const { customerId } = (await inStore((tx) => tx.select().from(conversations)))[0] ?? { customerId: "" };
    expect((await inStore((tx) => readStage(tx, customerId))).view.agent).toEqual({ isPaused: true, blownBecause: reason, level: "mandat" });
    expect(await auditOf("agent.paused")).toMatchObject([{ actorType: "system", summary: `Sekring putus: ${reason}` }]);
    expect((await inStore((tx) => readMandate(tx))).blown).toEqual({ fuse: "agent_messages_per_conversation_per_hour", reason });
  });

  it("pertanyaan yang belum terjawab kembali ke antrean, dan dikerjakan lagi sesudah pemilik menyalakannya", async () => {
    await limit({ agent_messages_per_conversation_per_hour: 1 });
    const first = await startRun("Halimun masih ada?");
    await work(first, script({ calls: [send("Masih, Kak.")] }));
    const second = await startRun("Kalau Puntang?");
    await work(second, script({ calls: [send("Ada juga, Kak.")] }));
    expect(await agentTexts()).toEqual(["Masih, Kak."]);

    const [conversationId = ""] = await resumeAgent(storeId());
    expect(await readStore()).toMatchObject({ agentPaused: false, pausedReason: null });
    const third = await tryToStart(conversationId);
    if (!third) throw new Error("Run tidak dibuat.");
    // Hitungannya mulai lagi dari nol. Tanpa ini sekringnya langsung putus lagi.
    await work(third, script({ calls: [send("Ada juga, Kak.")] }));
    expect(await agentTexts()).toEqual(["Masih, Kak.", "Ada juga, Kak."]);
    expect((await readRun(third)).status).toBe("completed");
  });

  it("jawaban yang tertahan sekring tidak hilang, walau janjinya sudah sempat terkirim", async () => {
    await limit({ agent_messages_per_conversation_per_hour: 1 });
    const run = await startRun("Ongkir ke Tebet berapa?");
    await work(run, script({ calls: [send("Kucek dulu ya, Kak.")] }, { calls: [send("Sudah kucek, Kak.")] }));
    expect(await agentTexts()).toEqual(["Kucek dulu ya, Kak."]);
    expect(await resumeAgent(storeId())).toHaveLength(1);
  });

  it("kartu pelanggan lain yang sedang menunggu ikut ditarik, dan tercatat sebagai kerja sistem", async () => {
    await limit({ agent_messages_per_conversation_per_hour: 1 });
    const waiting = await startRun("Boleh bayar di tempat?");
    await work(waiting, script({ calls: [call("ask_owner", { question: "Boleh bayar di tempat?" })] }));
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending"]);

    const run = await startRun("Halimun masih ada?", "Dimas Aryo");
    await work(run, script({ calls: [send("Satu")] }, { calls: [send("Dua")] }));
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["cancelled"]);
    expect(await readRun(waiting)).toMatchObject({ status: "cancelled", error: BLOWN });
    expect(await auditOf("approval.cancelled")).toMatchObject([{ actorType: "system" }]);
  });

  it("larangan biasa bukan sekring: agennya mencari jalan lain, dan toko tetap jalan", async () => {
    const run = await startRun("Diskon 40% dong");
    const { conversationId } = await readRun(run);
    const { code } = await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId: conversationId ?? "", name: "Sari Wulandari" }));
    await work(run, script({ calls: [call("apply_discount", { order_code: code, percent: 40 })] }, { calls: [send("Belum bisa, Kak.")] }));
    expect(await resultsOf(run)).toMatchObject([{ code: "POLICY_DENIED" }, { code: "ok" }]);
    expect(await readStore()).toMatchObject({ agentPaused: false, pausedReason: null });
  });

  it("Jeda biasa dari pemilik tidak mengulang hitungannya", async () => {
    await limit({ agent_messages_per_conversation_per_hour: 1 });
    await work(await startRun("Halimun masih ada?"), script({ calls: [send("Masih, Kak.")] }));
    await pauseAgent(storeId());
    await resumeAgent(storeId());
    expect(await readStore()).toMatchObject({ resumedAt: null });
    const next = await startRun("Kalau Puntang?");
    await work(next, script({ calls: [send("Ada juga, Kak.")] }));
    expect(await lastRule(next)).toMatchObject({ ruleId: "BRK-MSG" });
  });
});

describe("pesan per jam", () => {
  it("dihitung untuk tiap percakapan, dan yang lebih lama dari satu jam tidak ikut", async () => {
    await limit({ agent_messages_per_conversation_per_hour: 2 });
    const run = await startRun("Halimun masih ada?");
    const { conversationId } = await readRun(run);
    const { conversationId: other } = await say("Halo", "Dimas Aryo");
    const old = { tenantId: storeId(), sender: "agent" as const, body: "Pesan lama" };
    await inStore((tx) =>
      tx.insert(messages).values([
        { ...old, conversationId: conversationId ?? "", createdAt: addMinutes(new Date(), -61) },
        { ...old, conversationId: conversationId ?? "", createdAt: addMinutes(new Date(), -59) },
        { ...old, conversationId: other, createdAt: new Date() },
        { ...old, conversationId: other, createdAt: new Date() },
        { ...old, conversationId: conversationId ?? "", sender: "system", createdAt: new Date() }, // Templat bukan pesan agen.
      ]),
    );
    await work(run, script({ calls: [send("Satu")] }, { calls: [send("Dua")] }));
    expect(await agentTexts()).toEqual(expect.arrayContaining(["Satu"]));
    expect(await agentTexts()).not.toContain("Dua");
  });
});

describe("diskon sehari", () => {
  // Satu Halimun Rp85.000, jadi diskon 10% berarti Rp8.500.
  const askDiscount = async (name: string, ...percents: number[]) => {
    const run = await startRun("Boleh minta diskon?", name);
    const { conversationId } = await readRun(run);
    const { code } = await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId: conversationId ?? "", name }));
    const turns = percents.map((percent) => ({ calls: [call("apply_discount", { order_code: code, percent })] }));
    const llm = script(...turns, { calls: [send("Siap, Kak.")] });
    await work(run, llm);
    return { run, resume: () => work(run, llm) };
  };

  it("dijumlahkan dari semua pesanan hari ini. Diskon yang diganti di pesanan yang sama tidak dihitung dua kali", async () => {
    await limit({ discount_total_per_day_idr: 11_900 });
    const sari = await askDiscount("Sari Wulandari", 10, 5); // Rp8.500, lalu diganti jadi Rp4.250.
    expect(await resultsOf(sari.run)).toMatchObject([{ code: "ok" }, { code: "ok" }, { code: "ok" }]);
    const dimas = await askDiscount("Dimas Aryo", 9); // Rp7.650, jadi jumlahnya tepat Rp11.900.
    expect((await resultsOf(dimas.run))[0]).toMatchObject({ code: "ok" });
    const lia = await askDiscount("Lia Kusuma", 1);
    expect(await lastRule(lia.run)).toMatchObject({ kind: "DENY", ruleId: "BRK-DISC", reason: "Diskon otomatis hari ini akan melewati Rp11.900." });
    expect(await readRun(lia.run)).toMatchObject({ status: "cancelled", error: BLOWN });
  });

  it("yang disetujui pemilik tidak ditahan dan tidak dihitung", async () => {
    await limit({ discount_total_per_day_idr: 10_000 });
    const sari = await askDiscount("Sari Wulandari", 20); // Rp17.000, di atas batas otomatis 10%.
    await decide({ kind: "approve" });
    await sari.resume();
    expect((await resultsOf(sari.run))[0]).toMatchObject({ code: "ok" });

    const dimas = await askDiscount("Dimas Aryo", 10);
    expect((await resultsOf(dimas.run))[0]).toMatchObject({ code: "ok" });
  });

  it("yang diberikan kemarin tidak ikut, juga bila sekringnya kemarin pernah putus", async () => {
    await limit({ discount_total_per_day_idr: 8_500 });
    const yesterday = new Date(startOfDay(new Date()).getTime() - 1);
    await inStore((tx) => tx.update(tenants).set({ resumedAt: addHours(yesterday, -1) }));
    await inStore((tx) =>
      tx.insert(auditLog).values({
        tenantId: storeId(), actorType: "agent", action: "order.discounted", entityType: "order", entityId: "pesanan-kemarin",
        summary: "Diskon kemarin", data: { discount_idr: 500_000, approval_id: null }, createdAt: yesterday,
      }),
    );
    const sari = await askDiscount("Sari Wulandari", 10);
    expect((await resultsOf(sari.run))[0]).toMatchObject({ code: "ok" });
  });

  it("draf yang diskonnya ditahan sekring tidak berubah harganya", async () => {
    await limit({ discount_total_per_day_idr: 8_499 });
    await askDiscount("Yoga Pratama", 10);
    expect(await inStore((tx) => tx.select({ idr: orders.discountIdr }).from(orders).where(eq(orders.status, "draft")))).toEqual([{ idr: 0 }]);
  });
});

describe("refund sehari", () => {
  const refund = async (name: string, code: string) => {
    const run = await startRun("Uangnya bisa dikembalikan?", name);
    await work(run, script({ calls: [call("issue_refund", { order_code: code })] }, { calls: [send("Siap, Kak.")] }));
    return run;
  };

  it("yang otomatis dihitung, yang disetujui pemilik tidak", async () => {
    await limit({ refunds_per_day: 1 }); // Tanpa refund otomatis, jadi yang ini selalu perlu restu.
    const intan = await refund("Mbak Intan", "KTH-1015");
    await decide({ kind: "approve" });
    await work(intan, script({ calls: [] }, { calls: [send("Siap, Kak.")] }));
    expect((await resultsOf(intan))[0]).toMatchObject({ tool: "issue_refund", code: "ok" });

    await limit({ refunds_per_day: 1 }, { refund: { auto_max_idr: 1_000_000 } });
    expect((await resultsOf(await refund("Dimas Aryo", "KTH-1008")))[0]).toMatchObject({ code: "ok" });
    const third = await refund("Mbak Intan", "KTH-1006");
    expect(await lastRule(third)).toMatchObject({ kind: "DENY", ruleId: "BRK-RFND", reason: "Refund otomatis hari ini sudah 1 kali." });
  });

  it("yang kemarin tidak ikut", async () => {
    await limit({ refunds_per_day: 1 }, { refund: { auto_max_idr: 1_000_000 } });
    expect((await resultsOf(await refund("Dimas Aryo", "KTH-1008")))[0]).toMatchObject({ code: "ok" });
    await owner`update refunds set created_at = now() - interval '1 day' where tenant_id = ${storeId()}`;
    expect((await resultsOf(await refund("Mbak Intan", "KTH-1006")))[0]).toMatchObject({ code: "ok" });
  });
});

describe("pekerjaan sehari", () => {
  it("yang melewati batas tidak dimulai, dan pesannya tetap antre sampai pemilik menyalakan Restu", async () => {
    await limit({ runs_per_day: 1 });
    await work(await startRun("Halimun masih ada?"), script({ calls: [send("Masih, Kak.")] }));
    const { conversationId } = await say("Halo", "Dimas Aryo");
    expect(await tryToStart(conversationId)).toBeNull();
    const reason = "Restu sudah bekerja 1 kali hari ini.";
    expect(await readStore()).toMatchObject({ agentPaused: true, pausedReason: reason });
    expect(await inStore((tx) => tx.select().from(messages).where(eq(messages.conversationId, conversationId)))).toMatchObject([{ runId: null, attempts: 0 }]);

    expect(await resumeAgent(storeId())).toEqual([conversationId]);
    expect(await tryToStart(conversationId)).not.toBeNull();
  });

  it("run kemarin tidak ikut", async () => {
    await limit({ runs_per_day: 1 });
    const { conversationId } = await say("Halo", "Dimas Aryo");
    const [row] = await inStore((tx) => tx.select().from(conversations).where(eq(conversations.id, conversationId)));
    await inStore((tx) =>
      tx.insert(agentRuns).values({
        tenantId: storeId(), triggerType: "customer_message", scope: "customer", goal: "Run kemarin", conversationId: row?.id, status: "completed",
        mandateVersion: 1, autonomyLevel: "mandat", startedAt: addHours(startOfDay(new Date()), -1), finishedAt: new Date(),
      }),
    );
    expect(await tryToStart(conversationId)).not.toBeNull();
  });
});

it("halaman Batas Kuasa menampilkan yang sudah terpakai", async () => {
  const usage = async () => (await inStore((tx) => readMandate(tx))).usage;
  expect(await usage()).toEqual({ agent_messages_per_conversation_per_hour: 0, discount_total_per_day_idr: 0, refunds_per_day: 0, bulk_recipients_per_day: 0, runs_per_day: 0 });

  const run = await startRun("Halimun 1, minta diskon dong", "Dimas Aryo");
  const { conversationId } = await readRun(run);
  const { code } = await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId: conversationId ?? "", name: "Dimas Aryo" }));
  await work(run, script({ calls: [call("apply_discount", { order_code: code, percent: 10 })] }, { calls: [send("Sudah, Kak.")] }, { calls: [send("Ada lagi?")] }));
  await work(await startRun("Halo"), script({ calls: [send("Halo, Kak.")] }));
  // Untuk pesan yang ditampilkan percakapan yang terbanyak, bukan jumlah seluruh toko.
  expect(await usage()).toEqual({ agent_messages_per_conversation_per_hour: 2, discount_total_per_day_idr: 8_500, refunds_per_day: 0, bulk_recipients_per_day: 0, runs_per_day: 2 });
});
