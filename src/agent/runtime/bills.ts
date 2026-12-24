import type { payments, refunds } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { openConversation } from "../../domain/conversations/messages.ts";
import { cancelOrder } from "../../domain/orders/cancel.ts";
import { listOldBills, markLinkClosed } from "../../domain/payments/bill.ts";
import { settleRefund as saveOutcome } from "../../domain/payments/refund.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { logError } from "../../lib/logger.ts";
import { formatRupiah } from "../../lib/money.ts";
import { settlePayment } from "./events.ts";
import { sendNotice } from "./notice.ts";

type Payment = typeof payments.$inferSelect;

// Menanyakan satu tagihan ke penyedianya, dan melunasi pesanannya bila memang sudah dibayar. Hasilnya percakapan yang
// harus dilanjutkan agen, atau null.
export async function settleBill(tenantId: string, payment: Payment): Promise<string | null> {
  if (payment.status === "paid" || (await paymentProvider(payment.provider).getStatus(payment)) !== "paid") return null;
  return withTenant(tenantId, (tx) => settlePayment(tx, { tenantId, orderId: payment.orderId, now: new Date() }));
}

// Sebagian penyedia baru memastikan refund-nya beberapa saat kemudian. Yang gagal tidak diulang sendiri: uangnya masih di
// toko, dan pemilik yang mengurusnya lewat penyedianya.
export async function settleRefund(tenantId: string, { provider, refund }: { provider: Payment["provider"]; refund: typeof refunds.$inferSelect }): Promise<void> {
  const status = await paymentProvider(provider).getRefund(refund.providerRef);
  if (status === "pending") return;
  await withTenant(tenantId, async (tx) => {
    const order = await saveOutcome(tx, { tenantId, refundId: refund.id, status });
    if (!order || status === "failed") return;
    const conversationId = await openConversation(tx, { tenantId, customerId: order.customerId });
    await sendNotice(tx, { tenantId, conversationId, runId: null, text: `Dana ${formatRupiah(refund.amountIdr)} untuk ${order.code} sudah dikembalikan, Kak.` });
  });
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
