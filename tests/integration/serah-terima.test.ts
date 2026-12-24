import { asc, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { auditLog, conversations, customers, messages, tenants } from "@/db/schema";
import { call, freshStore, script, send, work } from "./agent-helpers";

// Siapa yang melayani sebuah percakapan: agen atau pemilik.
const { inStore, say, startRun, tryToStart, readRun, readChat, readApprovals, resultsOf, setMandate, decide } = freshStore();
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

it("pelanggan yang diblokir tidak dikirimi apa pun", async () => {
  const run = await startRun(REQUEST);
  await inStore((tx) => tx.update(customers).set({ isBlocked: true }));
  await work(run, script({ calls: [handOver] }));
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
  expect(await statuses()).toMatchObject([{ status: "human" }]);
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
  expect(await readRun(run)).toMatchObject({ status: "cancelled", resultSummary: null, error: "dihentikan pemilik" });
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
