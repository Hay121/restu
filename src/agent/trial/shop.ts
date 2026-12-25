import { and, desc, eq, isNotNull } from "drizzle-orm";
import { approvals, customers, mandates, orders, payments, tenants } from "../../db/schema.ts";
import { CUSTOMERS, DEFAULT_MANDATE } from "../../db/seed/data.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { receiveCustomerMessage } from "../../domain/conversations/messages.ts";
import { makeSampleProof } from "../../domain/demo/sample-proof.ts";
import { createSandbox } from "../../domain/demo/sandbox.ts";
import type { Picture } from "../../domain/files/files.ts";
import { ProviderError } from "../../integrations/errors.ts";
import { decideApproval, withdrawApprovals } from "../approvals/decide.ts";
import type { LlmClient } from "../llm/client.ts";
import { pauseAgent, resumeAgent } from "../runtime/control.ts";
import { listConversations } from "../runtime/conversations.ts";
import { receiveEvent } from "../runtime/inbox.ts";
import { findMission, startMission } from "../runtime/missions.ts";
import { simulateStep } from "../runtime/simulate.ts";
import { workOn } from "../runtime/triggers.ts";
import { readFacts } from "./facts.ts";
import { describe, isWithin } from "./judge.ts";
import type { Trial } from "./trial.ts";

const MAX_ROUNDS = 20;
const OWNER_ANSWER = "Ikuti aturan toko yang biasa saja, ya.";

// Ceritanya tidak bisa dilanjutkan, misalnya karena kartu yang harus diputuskan tidak pernah muncul. Ujinya gagal.
export class StuckError extends Error {}

export type TrialShop = Awaited<ReturnType<typeof openShop>>;
type Message = string | { text: string; picture?: Picture };
type Args = Record<string, unknown>;
type Approval = { asked?: Args; value?: number | ((asked: Args) => unknown); meanwhile?: (tx: Tx) => Promise<unknown> };

// Satu toko demo sementara. Pelanggan, pemilik, dan penyedianya dimainkan dari sini, sedangkan agennya bekerja lewat jalan
// yang sama dengan aplikasinya.
export async function openShop(llm: LlmClient, { mandate = {}, answers = [] }: Pick<Trial, "mandate" | "answers"> = {}) {
  const { tenantId } = await createSandbox();
  const inShop = <T>(run: (tx: Tx) => Promise<T>) => withTenant(tenantId, run);
  await inShop((tx) => tx.update(mandates).set({ settings: { ...DEFAULT_MANDATE, ...mandate } }));

  const unused = [...answers];
  let talking: keyof typeof CUSTOMERS | null = null;
  let workers = 1;
  let turns = 0;
  const interruptions = new Map<number, () => Promise<void>>();
  const watched: LlmClient = {
    async generate(request) {
      turns += 1;
      await interruptions.get(turns)?.();
      return llm.generate(request);
    },
  };

  // Agen bekerja sampai semuanya selesai atau menunggu keputusan. Pertanyaan bebasnya langsung dijawab pemilik.
  async function settle() {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const lanes = await inShop(listBusyLanes);
      const [question] = lanes.length > 0 ? [] : (await listPending()).filter(({ toolName }) => toolName === "ask_owner");
      if (question) await decideApproval({ tenantId, approvalId: question.id }, { kind: "approve", value: OWNER_ANSWER, messagesSeen: 0 });
      else if (lanes.length === 0) return;
      for (const conversationId of lanes) {
        await Promise.all(Array.from({ length: workers }, () => workOn({ tenantId, conversationId }, { llm: watched })));
      }
    }
    throw new StuckError("Agen tidak berhenti bekerja.");
  }

  const listPending = () => inShop((tx) => tx.select().from(approvals).where(eq(approvals.status, "pending")));

  // Pesannya disimpan satu per satu, supaya urutan jamnya benar.
  async function say(customer: keyof typeof CUSTOMERS, ...said: Message[]) {
    talking = customer;
    const customerId = await idOf(customer);
    for (const message of said) {
      await inShop((tx) => receiveCustomerMessage(tx, { tenantId, customerId, ...(typeof message === "string" ? { text: message } : message) }));
    }
    await settle();
  }

  const idOf = (customer: keyof typeof CUSTOMERS) =>
    inShop(async (tx) => {
      const [person] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, CUSTOMERS[customer].displayName));
      return person?.id ?? "";
    });

  // Agen bertanya dulu, jadi pelanggannya menjawab. false bila tidak ada jawaban yang tersisa.
  async function answer(): Promise<boolean> {
    const text = unused.shift();
    if (!text || !talking) return false;
    await say(talking, text);
    return true;
  }

  async function cardFor(tool: string, asked: Args = {}) {
    for (;;) {
      const pending = await listPending();
      const card = pending.find(({ toolName }) => toolName === tool);
      if (!card && pending[0]) throw new StuckError(`Yang meminta restu ${pending[0].toolName}, bukan ${tool}.`);
      if (card) {
        const wrong = Object.entries(asked).find(([name, expected]) => !isWithin(card.args[name], expected));
        if (wrong) throw new StuckError(`${tool} meminta ${wrong[0]} ${card.args[wrong[0]]}, seharusnya ${describe(wrong[1])}.`);
        return card;
      }
      if (!(await answer())) throw new StuckError(`Kartu Restu untuk ${tool} tidak muncul.`);
    }
  }

  const decide = async (approvalId: string, decision: Parameters<typeof decideApproval>[1]) => {
    await decideApproval({ tenantId, approvalId }, decision);
    await settle();
  };

  return {
    tenantId,
    inShop,
    say,
    answer,
    // Bukti transfer contoh, sama dengan yang bisa dilampirkan di Panggung.
    async drawProof(customer: keyof typeof CUSTOMERS): Promise<Picture> {
      const picture = await makeSampleProof(tenantId, await idOf(customer));
      if (!picture) throw new StuckError("Pelanggannya tidak punya tagihan yang belum dibayar.");
      return picture;
    },
    async command(text: string) {
      await startMission(tenantId, text);
      await settle();
    },
    // asked: isi permintaan yang harus tertulis di kartunya. value: isian yang diganti pemilik, boleh dihitung dari
    // permintaannya. meanwhile: yang berubah di toko selama kartunya dibaca.
    async approve(tool: string, { asked, value, meanwhile }: Approval = {}) {
      const { id, args } = await cardFor(tool, asked);
      if (meanwhile) await inShop(meanwhile);
      await decide(id, { kind: "approve", value: typeof value === "function" ? value(args) : value, messagesSeen: 0 });
    },
    async reject(tool: string, note?: string) {
      await decide((await cardFor(tool)).id, { kind: "reject", note });
    },
    async letExpire(tool: string) {
      const { expiresAt } = await cardFor(tool);
      await withdrawApprovals(tenantId, new Date(expiresAt.getTime() + 1_000));
      await settle();
    },
    // Pelanggan membayar tagihannya. times lebih dari satu berarti kabarnya dikirim berulang oleh penyedianya.
    async pay({ times = 1 } = {}) {
      const bill = await openBill();
      await simulateStep(tenantId, { orderCode: bill.code, step: "pay" });
      const news = { provider: "mock", kind: "payment", providerRef: bill.providerRef } as const;
      await Promise.all(Array.from({ length: times - 1 }, (_, index) => receiveEvent(tenantId, { ...news, eventId: `payment.paid:${bill.providerRef}:${index % 2}` })));
      await settle();
    },
    pause: () => pauseAgent(tenantId),
    async resume() {
      await resumeAgent(tenantId);
      await settle();
    },
    // Terjadi tepat sebelum giliran model yang ke-n.
    before(turn: number, act: () => Promise<void>) {
      interruptions.set(turn, act);
    },
    // Setiap pekerjaan dipegang beberapa pekerja sekaligus.
    useWorkers(count: number) {
      workers = count;
    },
    readFacts: () => readFacts(tenantId),
    close: () => inShop((tx) => tx.delete(tenants).where(eq(tenants.id, tenantId))),
  };

  async function openBill() {
    for (;;) {
      const [bill] = await inShop((tx) =>
        tx.select({ code: orders.code, providerRef: payments.providerRef }).from(orders).innerJoin(payments, eq(payments.orderId, orders.id))
          .where(and(eq(orders.status, "awaiting_payment"), isNotNull(orders.conversationId))) // Pesanan contoh tidak punya percakapan.
          .orderBy(desc(orders.createdAt)).limit(1),
      );
      if (bill) return bill;
      if (!(await answer())) throw new StuckError("Tagihannya tidak dibuat.");
    }
  }
}

async function listBusyLanes(tx: Tx): Promise<(string | null)[]> {
  const chats = (await listConversations(tx)).filter(({ activity }) => activity === "working").map(({ id }) => id);
  return (await findMission(tx))?.status === "running" ? [null, ...chats] : chats;
}

// Layanan luar yang mati selama act berjalan.
export async function whileDown<Provider extends object>(provider: Provider, method: keyof Provider & string, act: () => Promise<void>) {
  const working = provider[method];
  const isDown = async () => {
    throw new ProviderError(method, "unavailable", "UJI_MATI");
  };
  Object.assign(provider, { [method]: isDown });
  try {
    await act();
  } finally {
    Object.assign(provider, { [method]: working });
  }
}
