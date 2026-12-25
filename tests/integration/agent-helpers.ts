import { setTimeout as sleep } from "node:timers/promises";
import { asc, desc, eq } from "drizzle-orm";
import { afterAll, beforeEach, vi } from "vitest";
import { decideApproval } from "@/agent/approvals/decide";
import type { LlmClient, LlmRequest } from "@/agent/llm/client";
import { scriptedClient, type ScriptedTurn } from "@/agent/llm/fake";
import { advance } from "@/agent/runtime/advance";
import { listSteps, type RunRef } from "@/agent/runtime/history";
import { parseMandate, type Mandate } from "@/agent/policy/mandate";
import { receiveEvent } from "@/agent/runtime/inbox";
import { startNextRun } from "@/agent/runtime/triggers";
import { openProposal } from "@/agent/trust/proposals";
import { agentRuns, approvals, customers, mandates, messages, orders, trustStats } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { withTenant, type Tx } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { createSandbox } from "@/domain/demo/sandbox";
import type { Picture } from "@/domain/files/files";
import { upsertDraftOrder } from "@/domain/orders/draft";
import { paySimulatedBill } from "@/domain/payments/simulate";
import { saveQuotes } from "@/domain/shipping/quotes";
import { cleanUp } from "./helpers";

// Satu toko demo baru untuk tiap tes, dengan cara menulis sebagai pelanggan dan membaca hasil kerja agen.
export function freshStore() {
  const stores: { id: string }[] = [];
  let tenantId = "";
  beforeEach(async () => {
    tenantId = (await createSandbox()).tenantId;
    stores.push({ id: tenantId });
    return () => vi.restoreAllMocks();
  });
  afterAll(() => cleanUp(...stores));

  const inStore = <T>(run: Parameters<typeof withTenant<T>>[1]) => withTenant(tenantId, run);
  const say = (text: string, name = "Sari Wulandari", picture?: Picture) =>
    inStore(async (tx) => {
      return receiveCustomerMessage(tx, { tenantId, customerId: await customerId(tx, name), text, picture });
    });
  const readRun = ({ runId }: RunRef) =>
    inStore(async (tx) => {
      const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
      return { ...run, steps: await listSteps(tx, runId) };
    });

  const readApprovals = () => inStore((tx) => tx.select().from(approvals).orderBy(desc(approvals.createdAt)));

  return {
    storeId: () => tenantId,
    inStore,
    say,
    readApprovals,
    setMandate: (change: Partial<Mandate>) => inStore((tx) => tx.update(mandates).set({ settings: { ...DEFAULT_MANDATE, ...change } })),
    // Memutuskan kartu yang terbaru, seperti pemilik yang menekan tombolnya sesudah membaca semua pesan.
    async decide(decision: { kind: "approve"; value?: unknown; messagesSeen?: number } | { kind: "reject"; note?: string; saveAsNote?: boolean }, now?: Date) {
      const [latest] = await readApprovals();
      return decideApproval({ tenantId, approvalId: latest?.id ?? "" }, decision.kind === "approve" ? { messagesSeen: 99, ...decision } : decision, now);
    },
    // Dua perubahan yang bertumpuk: yang kedua datang sesudah yang pertama menulis, tetapi sebelum ia tersimpan.
    async overlap(first: (tx: Tx) => Promise<unknown>, second: () => Promise<unknown>) {
      const [written, saved] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
      const one = inStore(async (tx) => {
        await first(tx);
        written.resolve();
        await saved.promise;
      });
      await Promise.race([written.promise, one]);
      const other = second();
      await Promise.race([Promise.allSettled([other]), sleep(500)]);
      saved.resolve();
      return Promise.allSettled([one, other]);
    },
    // Usulan Naik Kepercayaan yang langsung diajukan, tanpa lima permintaan yang mendahuluinya.
    propose: (patternKey = "discount:15-20", to = 20) =>
      inStore(async (tx) => {
        const [current] = await tx.select().from(mandates);
        await tx.insert(trustStats).values({ tenantId, patternKey, streak: 5, approved: 5 });
        await openProposal(tx, { tenantId, patternKey, to, streak: 5, mandate: parseMandate(current?.settings ?? {}) });
      }),
    async startRun(text: string, name?: string, picture?: Picture): Promise<RunRef> {
      const run = await startNextRun(tenantId, (await say(text, name, picture)).conversationId);
      if (!run) throw new Error("Run tidak dibuat.");
      return run;
    },
    tryToStart: (conversationId: string) => startNextRun(tenantId, conversationId),
    pay: (providerRef: string) => pay(tenantId, providerRef),
    readRun,
    resultsOf: async (run: RunRef) =>
      (await readRun(run)).steps.flatMap((step) =>
        step.type === "tool_result" ? [{ tool: step.toolName, code: step.payload.ok ? "ok" : step.payload.error.code }] : [],
      ),
    readChat: () =>
      inStore((tx) =>
        tx.select({ sender: messages.sender, body: messages.body, runId: messages.runId }).from(messages).orderBy(asc(messages.createdAt)),
      ),
  };
}

export async function readOrderByCode(tx: Tx, code: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.code, code));
  if (!order) throw new Error(`${code} tidak ada.`);
  return order;
}

// Pelanggan membayar di halaman simulasi, lalu kabarnya sampai ke toko. Hasilnya percakapan yang harus dikerjakan agen.
export async function pay(tenantId: string, providerRef: string): Promise<string[]> {
  if (!(await withTenant(tenantId, (tx) => paySimulatedBill(tx, providerRef)))) return [];
  return receiveEvent(tenantId, { provider: "mock", eventId: `payment.paid:${providerRef}`, kind: "payment", providerRef });
}

export const work = (run: RunRef, llm: LlmClient) => advance(run, { llm, deadline: Date.now() + 100_000, busyWaitMs: 10 });

export const call = (name: string, args: object = {}) => ({ name, args: { reason: "Untuk tes.", ...args } });
export const send = (text: string, args: object = {}) => call("send_customer_message", { text, ...args });

export const turnsIn = ({ messages: history }: LlmRequest) => history.filter((message) => message.role === "model").length;

// Giliran pertama yang dibaca model: siapa pelanggannya, riwayat chatnya, dan pertanyaannya.
export function openingOf({ seen }: { seen: LlmRequest[] }) {
  const [first] = seen[0]?.messages ?? [];
  return first?.role === "user" ? first.text : "";
}

type Turn = ScriptedTurn | ((request: LlmRequest) => ScriptedTurn | Promise<ScriptedTurn>);

const customerId = async (tx: Tx, name: string) => {
  const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name));
  return customer?.id ?? "";
};

export const DISCOUNT_LIMITS = { automaticPct: DEFAULT_MANDATE.discount.auto_max_pct, highestPct: DEFAULT_MANDATE.discount.hard_max_pct };

// Draf yang siap ditagih, supaya create_payment_link benar-benar sampai ke pertanyaan "boleh otomatis atau tidak".
export async function saveDraft(tx: Tx, { tenantId, conversationId, name, qty = 1 }: { tenantId: string; conversationId: string; name: string; qty?: number }) {
  const now = new Date();
  const trip = { originPostal: "16122", destPostal: "60281", weightGram: 230 * qty };
  const rate = { courier: "simulasi", service: "reguler", costIdr: 22_000, eta: "2-4 hari" };
  const [quote] = await saveQuotes(tx, { tenantId, provider: "mock", ...trip }, [rate], now);
  return upsertDraftOrder(tx, {
    tenantId,
    conversationId,
    customerId: await customerId(tx, name),
    now,
    items: [{ sku: "KTH-HLM-200", qty }],
    destination: { recipient: name, street: "Jl. Contoh No. 21", city: "Surabaya", postalCode: "60281" },
    shippingQuoteId: quote?.id,
    discountLimits: DISCOUNT_LIMITS,
  });
}

// Naskah giliran demi giliran. Sesudah naskah habis, model menutup dengan teks. Isi seen: yang dibaca model tiap giliran.
export function script(...turns: Turn[]) {
  const seen: LlmRequest[] = [];
  const llm = scriptedClient("naskah-tes", async (request) => {
    seen.push(structuredClone(request));
    const turn = turns[turnsIn(request)];
    return typeof turn === "function" ? turn(request) : (turn ?? { text: "Selesai." });
  });
  return { ...llm, seen };
}
