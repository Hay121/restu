import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { agentRuns, agentSteps, auditLog, conversations, payments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listLatestMessages, listUnclaimedMessages } from "../../domain/conversations/messages.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { readStoreContents } from "../../domain/demo/store.ts";
import { listRecentOrders } from "../../domain/orders/find.ts";
import { formatClock } from "../../lib/time.ts";
import { collectSecrets } from "./mask.ts";
import { readTrace } from "./read.ts";

const MESSAGES_SHOWN = 50;
const RUNS_SHOWN = 3;
const ABANDONED_AFTER_MS = 8_000;

export type StageView = Awaited<ReturnType<typeof readStage>>["view"];

// Bertambah setiap kali ada yang berubah di toko ini: setiap aksi tulis masuk audit (INV-10), dan setiap
// langkah agen masuk agent_steps. Kedua tabel itu hanya bisa bertambah, jadi jumlah barisnya cukup sebagai penanda.
export async function readCursor(tx: Tx): Promise<number> {
  const [audits] = await tx.select({ total: count() }).from(auditLog);
  const [steps] = await tx.select({ total: count() }).from(agentSteps);
  return (audits?.total ?? 0) + (steps?.total ?? 0);
}

// Isi Panggung Demo untuk satu pelanggan. Dipakai halaman saat pertama dibuka dan /api/sync sesudahnya.
export async function readStage(tx: Tx, customerId: string) {
  const cursor = await readCursor(tx); // Dibaca paling awal: perubahan yang menyusul terlihat di pembacaan berikutnya.
  const customer = await findCustomer(tx, customerId);
  const [store] = await tx.select({ agentPaused: tenants.agentPaused }).from(tenants);
  const [conversation] = await tx
    .select()
    .from(conversations)
    .where(and(eq(conversations.customerId, customerId), ne(conversations.status, "closed")));

  const conversationId = conversation?.id;
  const waiting = conversationId ? await listUnclaimedMessages(tx, conversationId) : [];
  const runs = conversationId ? await listLatestRuns(tx, conversationId) : [];
  const chat = conversationId ? await listLatestMessages(tx, conversationId, MESSAGES_SHOWN) : [];
  const orders = await listRecentOrders(tx, customerId);
  const secrets = collectSecrets([customer, orders]);

  const active = runs.find((run) => run.status === "queued" || run.status === "running");
  const isListening = conversation?.status === "agent" && !store?.agentPaused && !customer.isBlocked;
  const needsAnswer = isListening && waiting.length > 0;
  // Run yang ditinggal pekerjanya, atau pesan yang tidak sempat memulai run. Yang dilihat pesan terbaru: selama
  // pelanggan masih mengetik, pekerja pesan terakhirnya yang akan memulai.
  const now = Date.now();
  const isAbandoned = active ? isUnlocked(active, now) : needsAnswer && isOld(waiting.at(-1), now);

  return {
    abandonedConversationId: conversationId && isAbandoned ? conversationId : null,
    view: {
      cursor,
      customerId,
      isWorking: active !== undefined || needsAnswer,
      chat: chat.map(({ id, sender, body, createdAt }) => ({ id, sender, text: body, time: formatClock(createdAt) })),
      orders: await withBills(tx, orders),
      runs: await Promise.all(runs.map((run) => readTrace(tx, run, secrets))),
      contents: await readStoreContents(tx),
    },
  };
}

const isUnlocked = (run: { lockedUntil: Date | null }, now: number) => !run.lockedUntil || run.lockedUntil.getTime() < now;
const isOld = (message: { createdAt: Date } | undefined, now: number) =>
  message !== undefined && now - message.createdAt.getTime() > ABANDONED_AFTER_MS;

const listLatestRuns = (tx: Tx, conversationId: string) =>
  tx.select().from(agentRuns).where(eq(agentRuns.conversationId, conversationId)).orderBy(desc(agentRuns.createdAt)).limit(RUNS_SHOWN);

async function withBills(tx: Tx, orders: Awaited<ReturnType<typeof listRecentOrders>>) {
  const bills = await tx
    .select({ orderId: payments.orderId, url: payments.url })
    .from(payments)
    .where(and(inArray(payments.orderId, orders.map((order) => order.id)), eq(payments.status, "pending")));
  return orders.map(({ id, code, status, items, discountPct, discountIdr, shippingCostIdr, totalIdr, shipping }) => ({
    code,
    status,
    items: items.map(({ name, qty, note, unitPriceIdr }) => ({ name, qty, note, totalIdr: unitPriceIdr * qty })),
    discountPct,
    discountIdr,
    shippingCostIdr,
    totalIdr,
    delivery: shipping && `${shipping.courier} ${shipping.service} ke ${shipping.address.city} ${shipping.address.postalCode}`,
    payUrl: bills.find((bill) => bill.orderId === id)?.url ?? null,
  }));
}
