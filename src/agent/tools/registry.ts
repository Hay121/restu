import { z } from "zod";
import type { ToolSpec } from "../llm/client.ts";
import type { RunScope } from "../policy/engine.ts";
import { adjustStock } from "./adjust-stock.ts";
import { applyDiscount } from "./apply-discount.ts";
import { askOwner } from "./ask-owner.ts";
import { bookCourier } from "./book-courier.ts";
import { cancelOrder } from "./cancel-order.ts";
import { checkPaymentStatus } from "./check-payment-status.ts";
import { checkShippingRates } from "./check-shipping-rates.ts";
import { confirmPaymentManually } from "./confirm-payment-manually.ts";
import { createDocument } from "./create-document.ts";
import { createPaymentLink } from "./create-payment-link.ts";
import { getCustomerContext } from "./get-customer-context.ts";
import { getSalesSummary } from "./get-sales-summary.ts";
import { handoverToHuman } from "./handover-to-human.ts";
import { issueRefund } from "./issue-refund.ts";
import { queryOrders } from "./query-orders.ts";
import { readTransferProof } from "./read-transfer-proof.ts";
import { readUploadedFile } from "./read-uploaded-file.ts";
import { scheduleFollowup } from "./schedule-followup.ts";
import { searchProducts } from "./search-products.ts";
import { sendBulkMessages } from "./send-bulk-messages.ts";
import { sendCustomerMessage } from "./send-customer-message.ts";
import type { Tool } from "./tool.ts";
import { trackShipment } from "./track-shipment.ts";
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
  readTransferProof,
  confirmPaymentManually,
  bookCourier,
  trackShipment,
  scheduleFollowup,
  issueRefund,
  cancelOrder,
  queryOrders,
  getSalesSummary,
  createDocument,
  readUploadedFile,
  adjustStock,
  sendBulkMessages,
  sendCustomerMessage,
  askOwner,
  handoverToHuman,
];

export const findTool = (name: string): Tool | undefined => TOOLS.find((tool) => tool.name === name);

// Alasan yang ditulis model saat memanggil tool. null bila argumennya salah bentuk.
export const reasonOf = (args: unknown): string | null => z.object({ reason: z.string() }).safeParse(args).data?.reason ?? null;

// Kalimat untuk pemilik tentang satu panggilan. output kosong bila belum, atau tidak berhasil, dikerjakan.
export function describeCall(name: string, args: unknown, output: unknown): string {
  const tool = findTool(name);
  if (!tool) return "Restu memang tidak bisa melakukan ini";
  const input = tool.input.safeParse(args);
  return input.success ? tool.describe(input.data, output) : "Panggilannya tidak bisa dibaca";
}

// Yang diceritakan ke model tentang tiap tool. Model hanya diberi tool untuk jenis run-nya.
export function toolSpecs(scope: RunScope): ToolSpec[] {
  return TOOLS.filter((tool) => tool.scopes.includes(scope)).map(({ name, description, input }) => {
    const inputSchema: Record<string, unknown> = { ...z.toJSONSchema(input) };
    delete inputSchema.$schema;
    return { name, description, inputSchema };
  });
}
