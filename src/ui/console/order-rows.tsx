import type { OrderRow } from "@/domain/orders/list";
import { formatRupiah } from "@/lib/money";
import { formatAge } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { GoodsRow, readGoods } from "./goods";
import { ConsoleLink } from "./link";
import { Rows } from "./rows";

// Kode ditulis lebih dulu untuk pembaca layar, tetapi yang dicari mata nama dan jumlahnya. Di tempat yang lebar status dan
// totalnya punya kolom sendiri, supaya mudah dibandingkan. Kalau sempit, misalnya karena hurufnya dibesarkan, semuanya bersusun.
const ROW =
  "grid grid-cols-1 gap-x-3 [grid-template-areas:'gambar''nama''isi''status''total''kode'] @min-[19rem]:grid-cols-[4.25rem_minmax(0,1fr)_auto] @min-[19rem]:[grid-template-areas:'gambar_nama_kode''gambar_isi_isi''gambar_status_total'] @2xl:grid-cols-[5rem_minmax(0,1fr)_11rem_7.5rem] @2xl:gap-x-5 @2xl:[grid-template-areas:'gambar_nama_status_total''gambar_isi_status_kode']";

export const OrderRows = ({ orders, now }: { orders: OrderRow[]; now: Date }) => (
  <div className="@container mt-3">
    <Rows>
      {orders.map(({ code, status, customerName, goods, totalIdr, createdAt }) => (
        <li key={code} className="not-first:border-t-[1.5px] not-first:border-garis">
          <ConsoleLink href={`/pesanan/${code}`} className={`group items-center px-4 py-3 -outline-offset-3 transition-colors hover:bg-air @2xl:px-5 ${ROW}`}>
            <GoodsRow goods={readGoods(goods)} most={3} className="text-[3.25rem] @min-[19rem]:justify-center [grid-area:gambar] motion-safe:transition-transform motion-safe:group-hover:scale-110 @2xl:text-[3.5rem]" />
            <span className="self-start text-sm whitespace-nowrap text-tinta-2 [grid-area:kode] @min-[19rem]:text-right">{code}</span>{" "}
            <span className="self-end font-bold wrap-anywhere [grid-area:nama]">{customerName}</span>
            <span className="self-end text-lg leading-snug font-extrabold tracking-[-0.02em] whitespace-nowrap [grid-area:total] @min-[19rem]:text-right">{formatRupiah(totalIdr)}</span>
            <span className="self-start text-sm text-pretty text-tinta-2 [grid-area:isi] @min-[19rem]:line-clamp-2">{goods}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 [grid-area:status] @2xl:block">
              <OrderStatusLabel status={status} /> <span className="text-sm text-tinta-2 @2xl:block">{`dipesan ${formatAge(createdAt, now)}`}</span>
            </span>
          </ConsoleLink>
        </li>
      ))}
    </Rows>
  </div>
);
