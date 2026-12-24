import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { readBacklog } from "@/agent/runtime/backlog";
import { conversations, customers, tenants } from "@/db/schema";
import { call, freshStore, script, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, say, startRun, setMandate, decide, readRun } = freshStore();
const backlog = () => inStore((tx) => readBacklog(tx));
const age = (conversationId: string, seconds: number) =>
  owner`update messages set created_at = now() - make_interval(secs => ${seconds}) where conversation_id = ${conversationId}`;

it("pesan baru ditunggu pekerjanya sendiri, dan baru dianggap terlewat sesudah 8 detik", async () => {
  const { conversationId } = await say("Halo");
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: false }]);
  await age(conversationId, 60);
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: true }]);
  await say("Masih di sini"); // Pelanggan masih mengetik, dan pesan terbarunya punya pekerjanya sendiri.
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: false }]);
});

it("run yang kuncinya masih berlaku sedang dikerjakan, yang sudah lewat boleh dilanjutkan siapa saja", async () => {
  const run = await startRun("Halo");
  const { conversationId } = await readRun(run);
  const lockFor = (seconds: number) =>
    owner`update agent_runs set status = 'running', locked_until = now() + make_interval(secs => ${seconds}) where id = ${run.runId}`;
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: true }]); // Belum ada pekerja yang mengambilnya.
  await lockFor(60);
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: false }]);
  await lockFor(-1);
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: true }]);
});

it("berisi semua percakapan di toko ini, bukan hanya yang sedang dilihat", async () => {
  const [first, second] = [await say("Halo"), await say("Halo", "Yoga Pratama")];
  expect((await backlog()).map(({ conversationId }) => conversationId).sort()).toEqual([first.conversationId, second.conversationId].sort());
});

it("run yang menunggu restu bukan pekerjaan agen, juga bila pelanggannya menulis lagi", async () => {
  await setMandate({ autonomy_level: "dampingi" });
  const run = await startRun("Halimun 1");
  await work(run, script({ calls: [call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] })] }));
  const { conversationId } = await say("Halo?");
  await age(conversationId, 60);
  expect(await backlog()).toEqual([]);
  await decide({ kind: "reject" });
  expect(await backlog()).toEqual([{ conversationId, isAbandoned: true }]);
});

it.each([
  ["tokonya dijeda", () => inStore((tx) => tx.update(tenants).set({ agentPaused: true }))],
  ["percakapannya diambil alih", () => inStore((tx) => tx.update(conversations).set({ status: "human" }))],
  ["pelanggannya diblokir", () => inStore((tx) => tx.update(customers).set({ isBlocked: true }).where(eq(customers.displayName, "Sari Wulandari")))],
])("tidak ada yang dikerjakan bila %s", async (_case, stop) => {
  await say("Halo");
  await stop();
  expect(await backlog()).toEqual([]);
});
