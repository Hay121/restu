import type { ChatView } from "@/agent/console/chats";
import { formatRupiah } from "@/lib/money";
import { OrderStatusLabel } from "@/ui/order-status";
import { ConsoleLink } from "./link";

// Pesanan terakhir pelanggan yang percakapannya dibuka.
export const CustomerOrders = ({ customer, orders }: Pick<ChatView, "customer" | "orders">) => (
  <section className="mt-6">
    <h2 className="text-lg font-bold">Pesanan {customer.name}</h2>
    <p className="text-sm text-tinta-2">{historyOf(customer, orders.length > 0)}</p>
    {orders.length > 0 && (
      <ul className="mt-2 divide-y divide-garis rounded-m border border-garis bg-permukaan">
        {orders.map(({ code, status, totalIdr }) => (
          <li key={code}>
            <ConsoleLink href={`/pesanan/${code}`} className="group flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-4 py-2">
              <span className="font-semibold underline-offset-4 group-hover:underline">{code}</span>
              <span className="tabular-nums">{formatRupiah(totalIdr)}</span>
              <span className="basis-full *:whitespace-normal">
                <OrderStatusLabel status={status} />
              </span>
            </ConsoleLink>
          </li>
        ))}
      </ul>
    )}
  </section>
);

// orderCount hanya menghitung pesanan yang ditagih dan tidak batal, sedangkan daftarnya memuat semuanya.
function historyOf({ orderCount, totalSpentIdr }: ChatView["customer"], hasOrders: boolean): string {
  if (orderCount === 0) return hasOrders ? "Belum ada pesanan yang jadi." : "Belum pernah memesan.";
  return `Sudah ${orderCount} kali memesan${totalSpentIdr > 0 ? `, belanjanya ${formatRupiah(totalSpentIdr)}` : ""}.`;
}
