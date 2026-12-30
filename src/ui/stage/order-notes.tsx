import { useState, type ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import { Fold } from "@/ui/fold";
import type { Act } from "@/ui/use-action";
import { FoldedOrder, isClosed, OrderCard } from "./order-card";
import { calledAs } from "./speech";

type Props = { orders: StageView["orders"]; customerName: string; isWorking: boolean; act: Act; children?: ReactNode };

// Pesanan pelanggan yang dibuka: yang masih berjalan sebagai nota, yang lama terlipat jadi satu baris. children: pengganti notanya
// selama belum ada yang berjalan.
// Yang selesai selagi dilihat tetap terbuka, supaya akhir ceritanya terbaca. Beri key per pelanggan, supaya daftar lamanya dibuat
// ulang.
export function OrderNotes({ orders, customerName, isWorking, act, children }: Props) {
  const [old] = useState(() => new Set(orders.filter(isClosed).map(({ code }) => code)));
  const folded = orders.filter((order) => old.has(order.code) && isClosed(order));
  const running = orders.filter((order) => !folded.includes(order));
  return (
    <div className="mt-4">
      {running.length > 0 ? (
        <ul aria-label={`Pesanan ${customerName}`} className="grid grid-cols-1 gap-4">
          {running.map((order) => (
            <OrderCard key={order.code} order={order} isWorking={isWorking} act={act} />
          ))}
        </ul>
      ) : (
        children
      )}
      {folded.length > 0 && (
        <Fold title={`Pesanan lama ${calledAs(customerName)} (${folded.length})`} className="mt-3 text-sm">
          <ul className="grid grid-cols-1 gap-3 pb-1">
            {folded.map((order) => (
              <FoldedOrder key={order.code} {...order} />
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}
