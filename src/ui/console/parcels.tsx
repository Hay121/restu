import type { OrderRow } from "@/domain/orders/list";
import { formatAge } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { GoodsRow, readGoods } from "./goods";
import { ConsoleLink } from "./link";

const LISTED = 4; // Jenis barang yang ditulis di labelnya. Selengkapnya di rinciannya.

// Pesanan yang sudah dibayar dan tinggal dikemas: dus yang masih terbuka, barangnya mengintip, labelnya di depan.
export const Parcels = ({ orders, now }: { orders: OrderRow[]; now: Date }) => (
  <ul className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-5 gap-y-6 @xl:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] @xl:gap-x-8">
    {orders.map((order) => (
      <li key={order.code} className="flex">
        <Parcel {...order} now={now} />
      </li>
    ))}
  </ul>
);

// Saat ditunjuk, barangnya terangkat sedikit dari dusnya.
function Parcel({ code, status, customerName, goods, createdAt, now }: OrderRow & { now: Date }) {
  const items = readGoods(goods);
  return (
    <ConsoleLink href={`/pesanan/${code}`} className="group flex w-full flex-col rounded-s outline-offset-8">
      <span className="flex h-20 items-end justify-center overflow-hidden px-2 @xl:h-26">
        <GoodsRow
          goods={items}
          most={4}
          className="translate-y-5 text-[6rem] [--tampak:0.42em] motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-y-2 @xl:translate-y-6 @xl:text-[7.5rem]"
        />
      </span>
      <span className="dus flex grow flex-col px-2.5 pt-6 pb-3.5 @xl:px-4 @xl:pt-7 @xl:pb-4">
        {/* Hanya kertas labelnya yang miring. Tulisannya lurus, supaya tetap tajam. */}
        <span className="relative isolate flex grow flex-col p-3 before:absolute before:inset-0 before:-z-10 before:-rotate-[0.7deg] before:bg-salinan before:shadow-kertas @xl:px-4">
          <span className="text-lg leading-tight font-extrabold wrap-anywhere">{customerName}</span>{" "}
          <span className="mt-1.5 mb-2.5 grid grid-cols-1 gap-0.5 text-sm leading-snug">
            {items.slice(0, LISTED).map(({ name, qty }, index) => (
              <span key={index} className="flex gap-1.5">
                <b className="font-extrabold">{qty}</b> <span className="min-w-0 text-pretty wrap-anywhere">{name}</span>
              </span>
            ))}
            {items.length > LISTED && <span>dan {items.length - LISTED} barang lain</span>}
          </span>
          <span className="mt-auto flex flex-wrap items-center gap-x-2 border-t-[1.5px] border-tinta/20 pt-2">
            <OrderStatusLabel status={status} /> <span className="text-sm">{`dipesan ${formatAge(createdAt, now)}`}</span>
          </span>
          <span className="text-sm">{code}</span>
        </span>
      </span>
    </ConsoleLink>
  );
}
