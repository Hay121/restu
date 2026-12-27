import type { ChatView } from "@/agent/console/chats";
import { formatRupiah } from "@/lib/money";
import { OrderSlip, type Slip } from "./order-slip";
import { Section } from "./page";

// Pesanan terakhir pelanggan yang percakapannya dibuka.
export const CustomerOrders = ({ customer, orders, now }: { customer: ChatView["customer"]; orders: Slip[]; now: Date }) => (
  <Section title={`Pesanan ${customer.name}`}>
    <p className="mt-0.5">{historyOf(customer, orders.length > 0)}</p>
    {orders.length > 0 && (
      <ul className="mt-3 grid gap-3">
        {orders.map((order) => (
          <OrderSlip key={order.code} {...order} now={now} />
        ))}
      </ul>
    )}
  </Section>
);

// orderCount hanya menghitung pesanan yang ditagih dan tidak batal, sedangkan daftarnya memuat semuanya.
function historyOf({ orderCount, totalSpentIdr }: ChatView["customer"], hasOrders: boolean): string {
  if (orderCount === 0) return hasOrders ? "Belum ada pesanan yang jadi." : "Belum pernah memesan.";
  return `Sudah ${orderCount} kali memesan${totalSpentIdr > 0 ? `, belanjanya ${formatRupiah(totalSpentIdr)}` : ""}.`;
}
