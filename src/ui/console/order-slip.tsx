import type { OrderRow } from "@/domain/orders/list";
import { formatRupiah } from "@/lib/money";
import { formatAge } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { GoodsRow, readGoods } from "./goods";
import { ConsoleLink } from "./link";

export type Slip = Pick<OrderRow, "code" | "status" | "totalIdr" | "goods" | "createdAt">;

// Nota kecil satu pesanan, dengan gambar barangnya. Nama pelanggannya sudah disebut di tempat nota ini ditaruh.
export const OrderSlip = ({ code, status, totalIdr, goods, createdAt, now }: Slip & { now: Date }) => (
  <li>
    <ConsoleLink href={`/pesanan/${code}`} className="bayang-kertas group block h-full rounded-s motion-safe:transition-transform motion-safe:hover:-translate-y-0.5">
      <span className="tepi-nota flex h-full flex-wrap gap-3 bg-kertas px-4 pt-3.5 pb-6">
        <GoodsRow goods={readGoods(goods)} most={2} className="w-19 shrink-0 justify-center self-center text-[3.75rem] *:not-first:-ml-[0.08em]!" />
        <span className="flex min-w-0 grow basis-36 flex-col">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-bold underline-offset-4 group-hover:underline">{code}</span>
            <span className="text-lg font-extrabold tracking-[-0.02em]">{formatRupiah(totalIdr)}</span>
          </span>
          <span className="mb-1.5 line-clamp-3 text-sm text-pretty text-tinta-2">{goods}</span>
          <span className="mt-auto flex flex-wrap items-center gap-x-2.5">
            <OrderStatusLabel status={status} /> <span className="text-sm text-tinta-2">{formatAge(createdAt, now)}</span>
          </span>
        </span>
      </span>
    </ConsoleLink>
  </li>
);
