import type { payments } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { cancelOrder } from "../../domain/orders/cancel.ts";
import { listOldBills, markLinkClosed } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { logError } from "../../lib/logger.ts";
import { settlePayment } from "./events.ts";

type Payment = typeof payments.$inferSelect;

// Menanyakan satu tagihan ke penyedianya, dan melunasi pesanannya bila memang sudah dibayar. Hasilnya percakapan yang
// harus dilanjutkan agen, atau null.
export async function settleBill(tenantId: string, payment: Payment): Promise<string | null> {
  if (payment.status === "paid" || (await paymentProvider(payment.provider).getStatus(payment)) !== "paid") return null;
  return withTenant(tenantId, (tx) => settlePayment(tx, { tenantId, orderId: payment.orderId, now: new Date() }));
}

// Menutup tautan bayar yang tidak berlaku lagi di penyedianya juga, dan membatalkan pesanan yang lewat waktu. Perubahan di
// toko selalu disimpan lebih dulu, jadi bila penyedianya sedang tidak bisa dihubungi, penutupannya dicoba lagi penyapu.
// Yang ternyata telanjur dibayar tetap dicatat, lalu diurus agen seperti pembayaran lain.
export async function closeOldBills(tenantId: string, now = new Date()): Promise<string[]> {
  const toWorkOn: string[] = [];
  for (const payment of await withTenant(tenantId, (tx) => listOldBills(tx, now))) {
    const { id, orderId } = payment;
    try {
      const outcome = await paymentProvider(payment.provider).close(payment);
      const conversationId = await withTenant(tenantId, async (tx) => {
        if (outcome === "paid") return settlePayment(tx, { tenantId, orderId, now });
        await cancelOrder(tx, { tenantId, orderId, actor: "system", why: "tagihannya lewat waktu" });
        await markLinkClosed(tx, id);
        return null;
      });
      if (conversationId) toWorkOn.push(conversationId);
    } catch (error) {
      logError("tautan bayar gagal ditutup", { tenantId, orderId }, error);
    }
  }
  return toWorkOn;
}
