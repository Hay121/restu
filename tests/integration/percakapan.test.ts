import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { agentRuns, conversations, messages } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { listLatestMessages, receiveCustomerMessage } from "@/domain/conversations/messages";
import { claimMessages, listUnclaimedMessages } from "@/domain/conversations/queue";
import { cleanUp, createStore, type Store } from "./helpers";

const stores: Store[] = [];
let store: Store;

beforeEach(async () => {
  store = await createStore("Toko percakapan");
  stores.push(store);
});
afterAll(() => cleanUp(...stores));

const inStore = <T>(run: Parameters<typeof withTenant<T>>[1]) => withTenant(store.id, run);
const say = (text: string) => inStore((tx) => receiveCustomerMessage(tx, { tenantId: store.id, customerId: store.customerId, text }));

it("dua pesan pertama yang bersamaan tetap satu percakapan", async () => {
  const [first, second] = await Promise.all([say("Halo"), say("Kak?")]);
  expect(first.conversationId).toBe(second.conversationId);
  expect(await inStore((tx) => tx.$count(messages))).toBe(2);
});

it("pesan sesudah percakapan ditutup membuka percakapan baru", async () => {
  const { conversationId } = await say("Halo");
  await inStore((tx) => tx.update(conversations).set({ status: "closed" }).where(eq(conversations.id, conversationId)));
  expect((await say("Halo lagi")).conversationId).not.toBe(conversationId);
});

it("pesan terakhir dibaca urut dari yang lama", async () => {
  await say("satu");
  await say("dua");
  const { conversationId } = await say("tiga");
  const latest = await inStore((tx) => listLatestMessages(tx, conversationId, 2));
  expect(latest.map(({ body }) => body)).toEqual(["dua", "tiga"]);
});

it("satu pesan hanya bisa diambil satu run", async () => {
  const { conversationId, messageId } = await say("Halo");
  const newRun = { tenantId: store.id, triggerType: "customer_message", scope: "customer", goal: "Uji", conversationId, mandateVersion: 1, autonomyLevel: "mandat" } as const;
  const claimedBy = await inStore(async (tx) => {
    const runs = await tx.insert(agentRuns).values([newRun, newRun]).returning({ id: agentRuns.id });
    for (const { id } of runs) await claimMessages(tx, id, [{ id: messageId }]);
    expect(await listUnclaimedMessages(tx, conversationId)).toEqual([]);
    const [message] = await tx.select().from(messages);
    return runs.findIndex(({ id }) => id === message?.runId);
  });
  expect(claimedBy).toBe(0);
});
