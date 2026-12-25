import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_ACTIONS } from "@/agent/policy/mandate";
import { release, replyAsOwner, takeOver } from "@/agent/runtime/control";
import { listConversations } from "@/agent/runtime/conversations";
import { handoverToHuman } from "@/agent/tools/handover-to-human";
import { auditLog, conversations, customers, messages, tenants } from "@/db/schema";
import { call, freshStore, openingOf, script, send, work } from "./agent-helpers";

// Siapa yang melayani sebuah percakapan: agen atau pemilik.
const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, resultsOf, setMandate, decide } = freshStore();
const HANDED_OVER = "Baik Kak, percakapan ini kuteruskan ke pemilik toko. Balasannya langsung di sini, ya.";
const auditOf = (action: string) => inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, action)));
const REQUEST = "Aku mau ngomong sama orangnya langsung dong.";
const REASON = "Pelanggan ingin berbicara langsung dengan orang.";
const handOver = call("handover_to_human", { reason: REASON });
const statuses = () =>
  inStore((tx) =>
    tx
      .select({ name: customers.displayName, status: conversations.status })
      .from(conversations)
      .innerJoin(customers, eq(customers.id, conversations.customerId))
      .orderBy(asc(customers.displayName)),
  );

const TAKEN_OVER = "percakapan diambil alih pemilik";
const inHand = (conversationId: string) => ({ tenantId: storeId(), conversationId });
const conversationOf = async (run: Parameters<typeof readRun>[0]) => inHand((await readRun(run)).conversationId ?? "");
const waitingIn = async (name = "Sari Wulandari") => (await inStore((tx) => listConversations(tx))).find(({ customerName }) => customerName === name);
const draft = call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] });

describe("agen menyerahkan percakapan", () => {
  it("agen langsung berhenti, dan pelanggan dikabari satu kali", async () => {
    await say("Halo", "Dimas Aryo");
    const run = await startRun(REQUEST);
    const llm = script({ calls: [handOver] });
    await work(run, llm);

    expect(await readRun(run)).toMatchObject({ status: "completed", error: null, resultSummary: expect.stringContaining(REASON) });
    expect(llm.seen).toHaveLength(1);
    expect((await readChat()).slice(1)).toMatchObject([
      { sender: "customer", body: REQUEST },
      { sender: "system", body: HANDED_OVER },
    ]);
    expect(await statuses()).toEqual([
      { name: "Dimas Aryo", status: "agent" }, // Percakapan lain tidak ikut diserahkan.
      { name: "Sari Wulandari", status: "human" },
    ]);
    expect(await auditOf("conversation.handed_over")).toMatchObject([{ actorType: "agent", actorId: run.runId }]);
  });

  it("agen yang baru saja membalas tidak ditimpali kabar yang sama", async () => {
    const run = await startRun(REQUEST);
    await work(run, script({ calls: [send("Siap Kak, kupanggilkan Kak Rina ya."), handOver] }));
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
    expect(await statuses()).toMatchObject([{ status: "human" }]);
  });

  // Blokirnya jatuh tepat sebelum percakapannya diserahkan. Lebih awal dari itu, run-nya sudah berhenti.
  it("pelanggan yang diblokir tidak dikirimi apa pun", async () => {
    const run = await startRun(REQUEST);
    const handOverNow = handoverToHuman.run;
    vi.spyOn(handoverToHuman, "run").mockImplementationOnce(async (tx, request) => {
      await inStore((other) => other.update(customers).set({ isBlocked: true }));
      return handOverNow(tx, request);
    });
    await work(run, script({ calls: [handOver] }));
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
    expect(await statuses()).toMatchObject([{ status: "human" }]);
    expect(await readRun(run)).toMatchObject({ status: "completed" });
  });

  it("aksi yang menyusul di giliran yang sama tidak dikerjakan", async () => {
    const run = await startRun(REQUEST);
    await work(run, script({ calls: [handOver, send("Ada lagi, Kak?")] }));
    expect(await resultsOf(run)).toEqual([{ tool: "handover_to_human", code: "ok" }]);
    expect((await readChat()).map(({ body }) => body)).toEqual([REQUEST, HANDED_OVER]);
  });

  it("pesan yang masuk tepat saat itu tidak memutar agen lagi, dan tetap menunggu pemilik", async () => {
    const run = await startRun(REQUEST);
    const llm = script(async () => {
      await say("Halo? Ada orang?");
      return { calls: [handOver] };
    });
    await work(run, llm);
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    expect(llm.seen).toHaveLength(1);
    const late = await inStore((tx) => tx.select().from(messages).where(eq(messages.body, "Halo? Ada orang?")));
    expect(late).toMatchObject([{ runId: null }]);
    expect(await tryToStart(late[0]?.conversationId ?? "")).toBeNull();
  });

  it("sesudahnya agen diam, apa pun yang ditulis pelanggan", async () => {
    await work(await startRun(REQUEST), script({ calls: [handOver] }));
    const { conversationId } = await say("Halimunnya masih ada?");
    expect(await tryToStart(conversationId)).toBeNull();
  });

  it("run yang dijeda pemilik di tengah jalan tetap disebut dihentikan, bukan diserahkan", async () => {
    const run = await startRun("Halimun ada?");
    const pause = async () => {
      await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
      return { calls: [send("Ada, Kak.")] };
    };
    await work(run, script({ calls: [call("search_products", { query: "halimun" })] }, pause));
    expect(await readRun(run)).toMatchObject({ status: "cancelled", resultSummary: null, error: "toko dijeda pemilik" });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
  });

  it("di tingkat Pantau menunggu restu, dan kalimat untuk pelanggannya terbaca di kartu", async () => {
    await setMandate({ autonomy_level: "pantau" });
    const run = await startRun(REQUEST);
    const llm = script({ calls: [handOver] });
    await work(run, llm);
    expect(await statuses()).toMatchObject([{ status: "agent" }]);
    expect(JSON.stringify((await readApprovals())[0]?.card)).toContain(HANDED_OVER);

    await decide({ kind: "approve" });
    await work(run, llm);
    expect(await statuses()).toMatchObject([{ status: "human" }]);
    expect((await readChat()).map(({ body }) => body)).toEqual([REQUEST, HANDED_OVER]);
  });

  it("bila pemilik ingin membaca setiap pesan dulu, percakapannya diserahkan tanpa mengirim apa pun", async () => {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, send_customer_message: "ask" } });
    const run = await startRun(REQUEST);
    await work(run, script({ calls: [handOver] }));
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    expect(await statuses()).toMatchObject([{ status: "human" }]);
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
    expect(await waitingIn()).toMatchObject({ isTakenOver: true, unanswered: [REQUEST] });
  });

  it("tetap menunggu balasan pemilik bila tokonya dijeda tepat sesudahnya", async () => {
    const run = await startRun(REQUEST);
    const handOverThenPause = handoverToHuman.run;
    vi.spyOn(handoverToHuman, "run").mockImplementation(async (tx, request) => {
      const result = await handOverThenPause(tx, request);
      await tx.update(tenants).set({ agentPaused: true });
      return result;
    });
    await work(run, script({ calls: [handOver] }));
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    expect(await waitingIn()).toMatchObject({ isTakenOver: true, unanswered: [REQUEST] });
  });

  it("pertanyaannya tetap menunggu pemilik, walau agen sempat bilang akan dipanggilkan", async () => {
    await work(await startRun(REQUEST), script({ calls: [send("Siap Kak, kupanggilkan Kak Rina ya."), handOver] }));
    expect(await waitingIn()).toMatchObject({ isTakenOver: true, activity: "idle", unanswered: [REQUEST] });
  });
});

describe("pemilik mengambil alih", () => {
  it("hanya menarik kartu dan menghentikan run di percakapan itu", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const [sari, dimas] = [await startRun("Halimun 1"), await startRun("Halimun 1", "Dimas Aryo")];
    for (const run of [sari, dimas]) await work(run, script({ calls: [draft] }));

    await takeOver(await conversationOf(sari));
    expect(await readRun(sari)).toMatchObject({ status: "cancelled", error: TAKEN_OVER });
    expect(await readRun(dimas)).toMatchObject({ status: "waiting_approval" });
    expect((await readApprovals()).map(({ runId, status }) => [runId, status])).toEqual([[dimas.runId, "pending"], [sari.runId, "cancelled"]]);
    expect(await waitingIn()).toMatchObject({ isTakenOver: true, activity: "idle", unanswered: ["Halimun 1"] });
    expect(await auditOf("conversation.taken_over")).toMatchObject([{ actorType: "owner" }]);
  });

  it("agen yang sedang bekerja berhenti tanpa mengirim apa pun, dan tidak meminta maaf", async () => {
    const run = await startRun("Halimun ada?");
    await work(run, script({ calls: [call("search_products", { query: "halimun" })] }, async () => {
      await takeOver(await conversationOf(run));
      return { calls: [send("Ada, Kak.")] };
    }));
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: TAKEN_OVER });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
  });

  it("balasan pemilik menjawab semua yang ditunggu, dan hanya boleh sesudah mengambil alih", async () => {
    const { conversationId } = await say("Halimun ada?");
    await say("Kirim ke Surabaya bisa?");
    const conversation = inHand(conversationId);
    await expect(replyAsOwner({ ...conversation, text: "Ada.", messagesSeen: 2 })).rejects.toMatchObject({ code: "NOT_TAKEN_OVER" });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "customer"]);

    await takeOver(conversation);
    await replyAsOwner({ ...conversation, text: "Ada Kak, bisa kirim ke Surabaya juga.", messagesSeen: 2 });
    expect((await readChat()).at(-1)).toMatchObject({ sender: "owner", body: "Ada Kak, bisa kirim ke Surabaya juga.", runId: null });
    expect(await waitingIn()).toMatchObject({ unanswered: [] });
    expect(await auditOf("message.sent")).toMatchObject([{ actorType: "owner", entityId: conversationId }]);
  });

  it("yang tidak dikirim dua kali hanya kalimat yang sama persis dengan pesan terakhir pemilik", async () => {
    const { conversationId } = await say("Siap");
    const conversation = inHand(conversationId);
    await takeOver(conversation);
    for (const text of ["Siap", "Siap", "Besok kukirim ya", "Siap"]) await replyAsOwner({ ...conversation, text, messagesSeen: 1 });
    expect((await readChat()).map(({ sender, body }) => `${sender}: ${body}`)).toEqual(["customer: Siap", "owner: Siap", "owner: Besok kukirim ya", "owner: Siap"]);
  });

  it("pesan yang belum tampil di layar pemilik tidak ikut dianggap terbalas", async () => {
    const { conversationId } = await say("Halimun ada?");
    const conversation = inHand(conversationId);
    await takeOver(conversation);
    await say("Eh, tidak jadi deh");
    const answer = { ...conversation, text: "Ada, Kak." };
    await expect(replyAsOwner({ ...answer, messagesSeen: 1 })).rejects.toMatchObject({ code: "NEW_MESSAGE" });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "customer"]);
    expect(await waitingIn()).toMatchObject({ unanswered: ["Halimun ada?", "Eh, tidak jadi deh"] });
    await replyAsOwner({ ...answer, messagesSeen: 2 });
    expect(await waitingIn()).toMatchObject({ unanswered: [] });
  });

  describe("selagi agen mengecek sesuatu yang baru ia janjikan", () => {
    const QUESTION = "Halimun ada? Ongkir ke Tebet berapa?";
    const promise = { calls: [send("Ada, Kak. Ongkirnya kucek dulu ya.")] };
    const looksUp = { calls: [call("search_products", { query: "halimun" })] };

    it("pertanyaannya menunggu balasan pemilik", async () => {
      const run = await startRun(QUESTION);
      await work(run, script(promise, async () => {
        await takeOver(await conversationOf(run));
        return looksUp;
      }));
      expect((await readRun(run)).status).toBe("cancelled");
      expect(await waitingIn()).toMatchObject({ unanswered: [QUESTION] });
    });

    it("yang sudah dibalas pemilik tidak dibuka lagi", async () => {
      const run = await startRun(QUESTION);
      await work(run, script(promise, async () => {
        const conversation = await conversationOf(run);
        await takeOver(conversation);
        await replyAsOwner({ ...conversation, text: "Rp10.000, Kak.", messagesSeen: 0 });
        return looksUp;
      }));
      expect((await readRun(run)).status).toBe("cancelled");
      expect(await waitingIn()).toMatchObject({ unanswered: [] });
    });
  });

  it("yang sudah dibalas pemilik tidak dijawab agen, tetapi terbaca olehnya di pertanyaan berikutnya", async () => {
    const { conversationId } = await say("Halimun ada?");
    const conversation = inHand(conversationId);
    await takeOver(conversation);
    await replyAsOwner({ ...conversation, text: "Ada Kak, baru disangrai.", messagesSeen: 1 });
    await release(conversation);
    expect(await waitingIn()).toMatchObject({ isTakenOver: false, activity: "idle" });
    expect(await tryToStart(conversationId)).toBeNull();

    const llm = script({ calls: [send("Siap, Kak.")] });
    await work(await startRun("Oke, dua ya"), llm);
    expect(openingOf(llm)).toContain('Pemilik toko: "Ada Kak, baru disangrai."');
    expect(await auditOf("conversation.released")).toMatchObject([{ actorType: "owner" }]);
  });

  it("yang belum sempat dibalas menjadi tugas agen lagi, termasuk yang tadi ia serahkan", async () => {
    const run = await startRun(REQUEST);
    await work(run, script({ calls: [handOver] }));
    await say("Halo?");
    await release(await conversationOf(run));
    expect(await waitingIn()).toMatchObject({ activity: "working", unanswered: [REQUEST, "Halo?"] });
    const llm = script({ calls: [send("Halo Kak, ada yang bisa kubantu?")] });
    const next = await tryToStart((await conversationOf(run)).conversationId);
    if (!next) throw new Error("Run tidak dibuat.");
    await work(next, llm);
    expect(openingOf(llm)).toContain(`<pesan_pelanggan>${REQUEST}\nHalo?</pesan_pelanggan>`);
    expect(await waitingIn()).toMatchObject({ activity: "idle", unanswered: [] });
  });

  it("yang tadi diserahkan agen dikerjakannya lagi, walau pelanggannya tidak menulis apa-apa sesudahnya", async () => {
    const run = await startRun(REQUEST);
    await work(run, script({ calls: [handOver] }));
    await release(await conversationOf(run));
    expect(await waitingIn()).toMatchObject({ activity: "working", unanswered: [REQUEST] });
  });

  it("jawaban yang disusun sebelum pemilik membalas tidak jadi dikirim, walau percakapannya sudah dikembalikan", async () => {
    const run = await startRun("Halimun ada?");
    await work(run, script(async () => {
      const conversation = await conversationOf(run);
      await takeOver(conversation);
      await replyAsOwner({ ...conversation, text: "Habis, Kak.", messagesSeen: 1 });
      await release(conversation);
      return { calls: [send("Ada, Kak.")] };
    }));
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: TAKEN_OVER });
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "owner"]);
    expect(await waitingIn()).toMatchObject({ activity: "idle" });
  });

  it("dikembalikan sebelum agennya sempat berhenti: ia melanjutkan, dan pertanyaannya tidak dibaca dua kali", async () => {
    const run = await startRun("Halimun ada?");
    const llm = script(async () => {
      await takeOver(await conversationOf(run));
      await release(await conversationOf(run));
      return { calls: [send("Ada, Kak.")] };
    });
    await work(run, llm);
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    expect((await readRun(run)).steps.filter(({ type }) => type === "user_message")).toHaveLength(1);
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent"]);
  });

  it("menekan tombolnya dua kali tidak tercatat dua kali", async () => {
    const conversation = inHand((await say("Halo")).conversationId);
    await takeOver(conversation);
    await takeOver(conversation);
    await release(conversation);
    await release(conversation);
    expect(await auditOf("conversation.taken_over")).toHaveLength(1);
    expect(await auditOf("conversation.released")).toHaveLength(1);
  });

  it("percakapan yang tidak ada di toko ini ditolak", async () => {
    const stranger = inHand(randomUUID());
    for (const attempt of [() => takeOver(stranger), () => release(stranger), () => replyAsOwner({ ...stranger, text: "Halo", messagesSeen: 0 })]) {
      await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });
});
