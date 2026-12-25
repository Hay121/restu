import type { OrderRow } from "@/domain/orders/list";
import { formatRupiah } from "@/lib/money";
import { formatAge } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { ConsoleLink } from "./link";

// Di layar lebar status dan totalnya punya kolom sendiri, supaya mudah dibandingkan. Di layar sempit totalnya di seberang
// nama, dan turun ke bawahnya bila tidak muat.
const ROW = "flex flex-wrap gap-x-4 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_9rem_7rem] @2xl:[grid-template-areas:'nama_status_total''isi_status_total']";

// isOneCustomer: semuanya milik satu pelanggan yang namanya sudah menjadi judul halaman.
export const OrderRows = ({ orders, now, isOneCustomer = false }: { orders: OrderRow[]; now: Date; isOneCustomer?: boolean }) => (
  <ul className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
    {orders.map(({ code, status, customerName, goods, totalIdr, createdAt }) => (
      <li key={code}>
        <ConsoleLink href={`/pesanan/${code}`} className={`group px-4 py-3 ${ROW}`}>
          <span className="min-w-0 flex-1 basis-40 [grid-area:nama]">
            <span className="font-semibold whitespace-nowrap underline-offset-4 group-hover:underline">{code}</span> {!isOneCustomer && customerName}
          </span>
          <span className="text-right font-semibold tabular-nums [grid-area:total] @2xl:self-center">{formatRupiah(totalIdr)}</span>
          <span className="line-clamp-2 basis-full text-sm text-tinta-2 [grid-area:isi]">{goods}</span>
          <span className="flex basis-full flex-wrap gap-x-3 self-center *:whitespace-normal [grid-area:status] @2xl:block">
            <OrderStatusLabel status={status} /> <span className="text-sm text-tinta-2 @2xl:block">{formatAge(createdAt, now)}</span>
          </span>
        </ConsoleLink>
      </li>
    ))}
  </ul>
);
