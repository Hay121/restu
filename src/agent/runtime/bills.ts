import type { payments } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { settlePayment } from "./events.ts";

type Payment = typeof payments.$inferSelect;

// Menanyakan satu tagihan ke penyedianya, dan melunasi pesanannya bila memang sudah dibayar. Hasilnya percakapan yang
// harus dilanjutkan agen, atau null.
export async function settleBill(tenantId: string, payment: Payment): Promise<string | null> {
  if (payment.status === "paid" || (await paymentProvider(payment.provider).getStatus(payment)) !== "paid") return null;
  return withTenant(tenantId, (tx) => settlePayment(tx, { tenantId, orderId: payment.orderId, now: new Date() }));
}
