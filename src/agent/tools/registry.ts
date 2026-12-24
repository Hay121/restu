import { z } from "zod";
import type { ToolSpec } from "../llm/client.ts";
import type { RunScope } from "../policy/engine.ts";
import { applyDiscount } from "./apply-discount.ts";
import { checkPaymentStatus } from "./check-payment-status.ts";
import { checkShippingRates } from "./check-shipping-rates.ts";
import { createPaymentLink } from "./create-payment-link.ts";
import { getCustomerContext } from "./get-customer-context.ts";
import { searchProducts } from "./search-products.ts";
import { sendCustomerMessage } from "./send-customer-message.ts";
import type { Tool } from "./tool.ts";
import { updatePlan } from "./update-plan.ts";
import { upsertDraftOrder } from "./upsert-draft-order.ts";

export const TOOLS: Tool[] = [
  updatePlan,
  searchProducts,
  getCustomerContext,
  checkShippingRates,
  upsertDraftOrder,
  applyDiscount,
  createPaymentLink,
  checkPaymentStatus,
  sendCustomerMessage,
];

export const findTool = (name: string): Tool | undefined => TOOLS.find((tool) => tool.name === name);

// Yang diceritakan ke model tentang tiap tool. Model hanya diberi tool untuk jenis run-nya.
export function toolSpecs(scope: RunScope): ToolSpec[] {
  return TOOLS.filter((tool) => tool.scopes.includes(scope)).map(({ name, description, input }) => {
    const inputSchema: Record<string, unknown> = { ...z.toJSONSchema(input) };
    delete inputSchema.$schema;
    return { name, description, inputSchema };
  });
}
