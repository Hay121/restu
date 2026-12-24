import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { scriptedClient } from "@/agent/llm/fake";
import { advance } from "@/agent/runtime/advance";
import type { Mandate } from "@/agent/policy/mandate";
import { listSteps } from "@/agent/runtime/history";
import { startCustomerRun } from "@/agent/runtime/triggers";
import { TOOLS } from "@/agent/tools/registry";
import type { Tool } from "@/agent/tools/tool";
import { customers, mandates } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { createSandbox } from "@/domain/demo/sandbox";
import { upsertDraftOrder } from "@/domain/orders/draft";
import { saveQuotes } from "@/domain/shipping/quotes";
import { cleanUp } from "./helpers";

// Tes terpenting menurut PRD §9.1: tool yang keputusannya "perlu restu" tidak pernah dikerjakan.
// Daftarnya dibaca dari registry, jadi tool baru langsung ikut terjaga. Yang ditambahkan di sini hanya contoh argumennya.

const items = [{ sku: "KTH-HLM-200", qty: 1 }];
const SAMPLE_ARGS: Record<string, object> = {
  update_plan: { steps: [{ title: "Satu", status: "done" }, { title: "Dua", status: "pending" }] },
  search_products: { query: "halimun" },
  get_customer_context: {},
  check_shipping_rates: { items, postal_code: "16424" },
  upsert_draft_order: { items },
  create_payment_link: { order_code: "KTH-1016" },
  check_payment_status: { order_code: "KTH-1016" },
  send_customer_message: { text: "Halo Kak!" },
};

let tenantId: string;
let customerId: string;

const greet = () =>
  withTenant(tenantId, (tx) => receiveCustomerMessage(tx, { tenantId, customerId, text: "Halo" }));

// Satu draf yang siap ditagih, supaya create_payment_link benar-benar sampai ke pertanyaan "boleh otomatis atau tidak".
beforeAll(async () => {
  tenantId = (await createSandbox()).tenantId;
  customerId = await withTenant(tenantId, async (tx) => {
    const [yoga] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Yoga Pratama"));
    return yoga?.id ?? "";
  });
  const { conversationId } = await greet();
  const now = new Date();
  await withTenant(tenantId, async (tx) => {
    const trip = { originPostal: "16122", destPostal: "60281", weightGram: 230 };
    const rate = { courier: "simulasi", service: "reguler", costIdr: 22_000, eta: "2-4 hari" };
    const [quote] = await saveQuotes(tx, { tenantId, provider: "mock", ...trip }, [rate], now);
    const destination = { recipient: "Yoga", street: "Jl. Contoh No. 21", city: "Surabaya", postalCode: "60281" };
    await upsertDraftOrder(tx, { tenantId, conversationId, customerId, now, items, destination, shippingQuoteId: quote?.id });
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => cleanUp({ id: tenantId }));

// Satu run yang modelnya hanya memanggil satu tool. Mengembalikan keputusan mesin kebijakan.
async function decisionFor(toolName: string, autonomyLevel: string, limits: Partial<Mandate> = {}) {
  const settings = { ...DEFAULT_MANDATE, autonomy_level: autonomyLevel, ...limits };
  await withTenant(tenantId, (tx) => tx.update(mandates).set({ settings }));
  const run = await startCustomerRun(tenantId, (await greet()).conversationId);
  if (!run) throw new Error("Run tidak dibuat.");

  const args = { reason: "Untuk tes.", ...SAMPLE_ARGS[toolName] };
  const llm = scriptedClient("naskah-tes", ({ messages }) =>
    messages.some((message) => message.role === "model") ? { text: "Selesai." } : { calls: [{ name: toolName, args }] },
  );
  await advance(run, { llm, deadline: Date.now() + 20_000 });
  const steps = await withTenant(tenantId, (tx) => listSteps(tx, run.runId));
  return steps.find((step) => step.type === "policy")?.payload.kind;
}

describe.each(["pantau", "dampingi"])("pada tingkat %s", (level) => {
  it.each(TOOLS.map((tool) => [tool.name, tool] as const))("%s", async (name, tool) => {
    expect(SAMPLE_ARGS, "tool baru perlu contoh argumen di tes ini").toHaveProperty(name);
    const run = vi.spyOn(tool, "run");
    const callOut = tool.callOut && vi.spyOn(tool as Required<Tool>, "callOut");

    const decision = await decisionFor(name, level);
    const isAutomatic = ["read", "meta"].includes(tool.risk) || (level === "dampingi" && tool.risk === "external_comm");
    expect(decision).toBe(isAutomatic ? "ALLOW" : "REQUIRE_APPROVAL");
    expect(run).toHaveBeenCalledTimes(isAutomatic ? 1 : 0);
    if (callOut) expect(callOut).toHaveBeenCalledTimes(isAutomatic ? 1 : 0);
  });
});

it("pada tingkat mandat, total di atas ambang toko tidak ditagih", async () => {
  const createLink = vi.spyOn(TOOLS.find(({ name }) => name === "create_payment_link") as Required<Tool>, "callOut");
  expect(await decisionFor("create_payment_link", "mandat", { order: { auto_max_idr: 1 } })).toBe("REQUIRE_APPROVAL");
  expect(createLink).not.toHaveBeenCalled();
});
