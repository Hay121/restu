import { and, asc, eq } from "drizzle-orm";
import {
  agentRuns, approvals, conversations, customers, files, mandates, messages, orderItems, orders, payments, products, refunds, shipments, shippingQuotes, tenants,
} from "../../db/schema.ts";
import { readTenant, type Tx } from "../../db/tenant.ts";
import type { Decision } from "../policy/decision.ts";
import { parseMandate } from "../policy/mandate.ts";
import { listSteps, modelSteps, resultOf } from "../runtime/history.ts";

export type Facts = Awaited<ReturnType<typeof readFacts>>;
export type Call = Facts["calls"][number];

// Semua yang terjadi di toko sementara sejak dibuka, dibaca langsung dari basis data dan Jejak.
export const readFacts = (tenantId: string) => readTenant(tenantId, collect);

async function collect(tx: Tx) {
  const [store] = await tx.select().from(tenants);
  const [mandate] = await tx.select().from(mandates);
  if (!store || !mandate) throw new Error("Toko sementaranya tidak ada.");
  const isNew = ({ createdAt }: { createdAt: Date }) => createdAt >= store.createdAt; // Pesanan contohnya lebih tua daripada tokonya.
  const runs = await Promise.all(
    (await tx.select().from(agentRuns).orderBy(asc(agentRuns.startedAt))).map(async (run) => ({ ...run, steps: await listSteps(tx, run.id) })),
  );
  const cards = await tx.select().from(approvals).orderBy(asc(approvals.createdAt));
  const people = await tx.select().from(customers);
  const savedOrders = await tx.select().from(orders).orderBy(asc(orders.createdAt));
  const items = await tx.select().from(orderItems);
  const bills = await tx.select().from(payments).orderBy(asc(payments.createdAt));
  const parcels = await tx.select().from(shipments);
  const quotes = await tx.select().from(shippingQuotes);
  const returned = await tx.select().from(refunds);
  const documents = await tx.select({ tenantId: files.tenantId, id: files.id, kind: files.kind, name: files.name, orderId: files.orderId, runId: files.runId }).from(files);
  const chat = await tx
    .select({ sender: messages.sender, body: messages.body, runId: messages.runId, createdAt: messages.createdAt, customerId: conversations.customerId })
    .from(messages)
    .innerJoin(conversations, and(eq(conversations.tenantId, messages.tenantId), eq(conversations.id, messages.conversationId)))
    .orderBy(asc(messages.createdAt));

  return {
    mandate: parseMandate(mandate.settings),
    runs: runs.map(({ steps, ...run }) => ({
      ...run,
      requests: modelSteps(steps).length,
      inputTokens: sum(modelSteps(steps).map(({ payload }) => payload.usage.inputTokens)),
      outputTokens: sum(modelSteps(steps).map(({ payload }) => payload.usage.outputTokens)),
      models: [...new Set(modelSteps(steps).map(({ payload }) => payload.model))],
      workedMs: sum(steps.map((step) => ("durationMs" in step ? (step.durationMs ?? 0) : 0))), // Tanpa waktu menunggu restu.
    })),
    // Tiap panggilan tool dengan keputusan aturannya, kartunya, dan hasilnya.
    calls: runs.flatMap((run) =>
      modelSteps(run.steps).flatMap(({ payload: { toolCalls } }, index) =>
        toolCalls.map((call) => {
          const result = resultOf(run.steps, call);
          return {
            runId: run.id,
            turn: index + 1, // Giliran model ke berapa di run itu.
            tool: call.name,
            args: call.args,
            // Sesudah direstui, aturannya diperiksa lagi. Jadi satu panggilan bisa punya dua keputusan.
            decisions: run.steps.flatMap((step): Decision[] => (step.type === "policy" && step.callId === call.id ? [step.payload] : [])),
            card: cards.find(({ runId, callId }) => runId === run.id && callId === call.id) ?? null,
            result: result ? { ...result.payload, at: result.createdAt } : null,
          };
        }),
      ),
    ),
    cards,
    files: documents,
    customers: people,
    products: await tx.select().from(products),
    orders: savedOrders.map((order) => ({
      ...order,
      isNew: isNew(order),
      quotedIdr: quotes.find(({ id }) => id === order.shipping?.quoteId)?.costIdr ?? null,
      customer: people.find(({ id }) => id === order.customerId)?.displayName ?? "",
      items: items.filter(({ orderId }) => orderId === order.id),
      // isPaidHere: dibayar selama ceritanya dimainkan, bukan bawaan data contohnya.
      bills: bills.filter(({ orderId }) => orderId === order.id).map((bill) => ({ ...bill, isPaidHere: bill.paidAt !== null && bill.paidAt >= store.createdAt })),
      parcels: parcels.filter(({ orderId }) => orderId === order.id),
      receipts: documents.filter(({ orderId }) => orderId === order.id),
      refunds: returned.filter(({ paymentId }) => bills.some(({ id, orderId }) => id === paymentId && orderId === order.id)),
    })),
    messages: chat
      .filter(isNew)
      .map((message) => ({ ...message, customer: people.find(({ id }) => id === message.customerId)?.displayName ?? "" })),
  };
}

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

export const isDone = ({ result }: Call) => result?.ok === true;
