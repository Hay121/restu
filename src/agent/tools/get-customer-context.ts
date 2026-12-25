import { z } from "zod";
import { findCustomer } from "../../domain/customers/find.ts";
import { listRecentOrders } from "../../domain/orders/find.ts";
import { REFUND_STATE } from "../../domain/payments/refund.ts";
import { reason } from "./inputs.ts";
import { defineTool, servedBy } from "./tool.ts";

export const getCustomerContext = defineTool({
  name: "get_customer_context",
  label: "Lihat riwayat pelanggan",
  description:
    "Membaca nama, alamat tersimpan, dan lima pesanan terakhir pelanggan yang sedang dilayani. " +
    "Pakai bila perlu alamatnya atau riwayat belanjanya. Pelanggan lain tidak bisa dibaca.",
  input: z.object({ reason }),
  risk: "read",
  scopes: ["customer", "event"],
  source: "basis data",
  async run(tx, { ctx }) {
    const { customerId } = servedBy(ctx);
    const customer = await findCustomer(tx, customerId);
    const orders = await listRecentOrders(tx, customerId);
    return {
      name: customer.displayName,
      saved_address: customer.address && {
        street: customer.address.street,
        city: customer.address.city,
        postal_code: customer.address.postalCode,
      },
      order_count: customer.orderCount,
      total_spent_idr: customer.totalSpentIdr,
      recent_orders: orders.map((order) => ({
        order_code: order.code,
        status: order.status,
        total_idr: order.totalIdr,
        ...(order.refund && { refunded_idr: order.refund.amountIdr, refund_status: REFUND_STATE[order.refund.status], refunded_items: order.refund.items }),
        items: order.items.map((item) => `${item.qty}x ${item.name} (${item.sku})`),
        ordered_at: order.createdAt.toISOString(),
      })),
    };
  },
  describe(_input, output) {
    if (!output) return "Membaca riwayat pelanggan";
    return output.order_count > 0 ? `${output.name} pernah memesan ${output.order_count} kali` : `${output.name} belum pernah memesan`;
  },
});
