import type { CustomerRow } from "@/domain/customers/list";
import { formatRupiah } from "@/lib/money";
import { formatAge } from "@/lib/time";
import { BlockedMark } from "./blocked-mark";
import { ConsoleLink } from "./link";

export const CustomerList = ({ customers, now }: { customers: CustomerRow[]; now: Date }) => (
  <ul className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
    {customers.map(({ id, name, isBlocked, orderCount, totalSpentIdr, lastOrderAt }) => (
      <li key={id}>
        <ConsoleLink href={`/pelanggan/${id}`} className="group flex flex-wrap items-baseline gap-x-4 px-4 py-3">
          <span className="min-w-0 flex-1 basis-40">
            <span className="mr-2 font-semibold underline-offset-4 group-hover:underline">{name}</span> {isBlocked && <BlockedMark />}
          </span>
          <span className="text-right font-semibold tabular-nums">{formatRupiah(totalSpentIdr)}</span>
          <span className="basis-full text-sm text-tinta-2">
            {lastOrderAt ? `${orderCount} pesanan, terakhir ${formatAge(lastOrderAt, now)}` : "Belum pernah memesan"}
          </span>
        </ConsoleLink>
      </li>
    ))}
  </ul>
);
