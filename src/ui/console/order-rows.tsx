import type { OrderRow } from "@/domain/orders/list";
import { formatRupiah } from "@/lib/money";
import { formatAge } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { ConsoleLink } from "./link";

// Letak nama, isi, status, dan total. Di layar lebar kolomnya sejajar, supaya mudah dibandingkan.
const AREAS = "[grid-template-areas:'nama_total''isi_isi''status_status'] md:grid-cols-[minmax(0,1fr)_9rem_7rem] md:[grid-template-areas:'nama_status_total''isi_status_total']";

export const OrderRows = ({ orders, now }: { orders: OrderRow[]; now: Date }) => (
  <ul className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
    {orders.map(({ code, status, customerName, goods, totalIdr, createdAt }) => (
      <li key={code}>
        <ConsoleLink href={`/pesanan/${code}`} className={`group grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-4 py-3 ${AREAS}`}>
          <span className="[grid-area:nama]">
            <span className="font-semibold underline-offset-4 group-hover:underline">{code}</span> {customerName}
          </span>
          <span className="line-clamp-2 text-sm text-tinta-2 [grid-area:isi]">{goods}</span>
          <span className="flex flex-wrap gap-x-3 self-center [grid-area:status] md:block">
            <OrderStatusLabel status={status} /> <span className="text-sm text-tinta-2 md:block">{formatAge(createdAt, now)}</span>
          </span>
          <span className="text-right font-semibold tabular-nums [grid-area:total] md:self-center">{formatRupiah(totalIdr)}</span>
        </ConsoleLink>
      </li>
    ))}
  </ul>
);
