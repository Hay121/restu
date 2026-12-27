import type { CustomerRow } from "@/domain/customers/list";
import { formatRupiah } from "@/lib/money";
import { formatAge } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { Meter } from "@/ui/meter";
import { BlockedMark } from "./blocked-mark";
import { ConsoleLink } from "./link";
import { Rows } from "./rows";

// Dari yang belanjanya paling banyak. Panjang batangnya dibanding pelanggan teratas, jadi bedanya terlihat tanpa membaca
// angkanya satu per satu.
export function CustomerList({ customers, now }: { customers: CustomerRow[]; now: Date }) {
  const most = Math.max(1, ...customers.map(({ totalSpentIdr }) => totalSpentIdr));
  return (
    <Rows className="mt-4">
      {customers.map((customer) => (
        <Customer key={customer.id} {...customer} part={customer.totalSpentIdr / most} now={now} />
      ))}
    </Rows>
  );
}

function Customer({ id, name, isBlocked, orderCount, totalSpentIdr, lastOrderAt, part, now }: CustomerRow & { part: number; now: Date }) {
  const hasSpent = totalSpentIdr > 0;
  return (
    <li className="not-first:border-t-[1.5px] not-first:border-garis">
      <ConsoleLink
        href={`/pelanggan/${id}`}
        className="group flex flex-wrap items-center gap-3.5 px-4 py-3 -outline-offset-3 transition-colors hover:bg-air sm:gap-5 sm:px-5 sm:py-3.5"
      >
        <span className="*:size-11 sm:*:size-13">
          <Avatar name={name} size="l" />
        </span>
        <span className="grid min-w-0 grow basis-40 items-baseline gap-x-3 @3xs:grid-cols-[minmax(0,1fr)_auto] @3xl:gap-x-6 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_8rem] @3xl:items-center">
          <span className="min-w-0">
            <span className="mr-1 font-bold wrap-anywhere underline-offset-4 group-hover:underline sm:text-lg">{name}</span> {isBlocked && <BlockedMark />}
          </span>
          <span className={`text-lg tracking-[-0.02em] @3xs:text-right @3xl:order-last ${hasSpent ? "font-extrabold" : "font-semibold text-tinta-2"}`}>{formatRupiah(totalSpentIdr)}</span>
          <span className="col-span-full min-w-0 text-sm text-tinta-2 @3xl:col-span-1">
            {hasSpent && (
              <span className="my-1.5 block">
                <Meter part={part} className="bg-garis-kuat" />
              </span>
            )}
            {lastOrderAt ? `${orderCount} pesanan, terakhir ${formatAge(lastOrderAt, now)}` : "Belum pernah memesan"}
          </span>
        </span>
      </ConsoleLink>
    </li>
  );
}
