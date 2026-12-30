import { useState, type ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import { Fold } from "@/ui/fold";
import type { Act } from "@/ui/use-action";
import { FoldedOrder, isClosed, OrderCard } from "./order-card";
import { calledAs } from "./speech";

type Order = StageView["orders"][number];
type Props = { orders: Order[]; customerName: string; isWorking: boolean; act: Act; focus?: string; children?: ReactNode };

// Pesanan pelanggan yang dibuka: yang masih berjalan sebagai nota, yang lama terlipat jadi satu baris. children: pengganti notanya
// selama belum ada yang berjalan. focus: kode pesanan yang dibicarakan cap di atasnya. Selama ada, pesanan yang lain ikut terlipat.
// Yang selesai selagi dilihat tetap terbuka, supaya akhir ceritanya terbaca. Beri key per pelanggan, supaya daftar lamanya dibuat
// ulang.
export function OrderNotes({ orders, customerName, isWorking, act, focus, children }: Props) {
  const [old] = useState(() => new Set(orders.filter(isClosed).map(({ code }) => code)));
  const isOld = (order: Order) => old.has(order.code) && isClosed(order);
  const folded = orders.filter((order) => isOld(order) || (focus !== undefined && order.code !== focus));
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
        <Fold title={`Pesanan ${folded.every(isOld) ? "lama" : "lain"} ${calledAs(customerName)} (${folded.length})`} className="mt-3 text-sm">
          <ul className="grid grid-cols-1 gap-3 pb-1">
            {folded.map((order) => (isOld(order) ? <FoldedOrder key={order.code} {...order} /> : <OrderCard key={order.code} order={order} isWorking={isWorking} act={act} />))}
          </ul>
        </Fold>
      )}
    </div>
  );
}
