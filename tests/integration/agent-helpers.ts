import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, vi } from "vitest";
import type { LlmClient, LlmRequest } from "@/agent/llm/client";
import { scriptedClient, type ScriptedTurn } from "@/agent/llm/fake";
import { advance } from "@/agent/runtime/advance";
import { listSteps, type RunRef } from "@/agent/runtime/history";
import { startCustomerRun } from "@/agent/runtime/triggers";
import { agentRuns, customers, messages } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { createSandbox } from "@/domain/demo/sandbox";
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
  const say = (text: string, name = "Sari Wulandari") =>
    inStore(async (tx) => {
      const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name));
      return receiveCustomerMessage(tx, { tenantId, customerId: customer?.id ?? "", text });
    });
  const readRun = ({ runId }: RunRef) =>
    inStore(async (tx) => {
      const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
      return { ...run, steps: await listSteps(tx, runId) };
    });

  return {
    inStore,
    say,
    async startRun(text: string, name?: string): Promise<RunRef> {
      const run = await startCustomerRun(tenantId, (await say(text, name)).conversationId);
      if (!run) throw new Error("Run tidak dibuat.");
      return run;
    },
    tryToStart: (conversationId: string) => startCustomerRun(tenantId, conversationId),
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

export const work = (run: RunRef, llm: LlmClient) => advance(run, { llm, deadline: Date.now() + 100_000, busyWaitMs: 10 });

export const call = (name: string, args: object = {}) => ({ name, args: { reason: "Untuk tes.", ...args } });
export const send = (text: string, args: object = {}) => call("send_customer_message", { text, ...args });

export const turnsIn = ({ messages: history }: LlmRequest) => history.filter((message) => message.role === "model").length;

type Turn = ScriptedTurn | ((request: LlmRequest) => ScriptedTurn | Promise<ScriptedTurn>);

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
