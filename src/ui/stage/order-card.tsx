import { ChevronDown } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import { ProductArt } from "@/ui/art/product-art";
import { OrderStatusLabel } from "@/ui/order-status";
import type { Act } from "@/ui/use-action";
import { DemoTools } from "./demo-tools";
import { OrderPath } from "./order-path";

type Order = StageView["orders"][number];

const FINISHED: Order["status"][] = ["delivered", "cancelled", "refunded"];

// Satu pesanan sebagai nota kecil. Yang masih berjalan terbuka dengan tahapannya, yang sudah selesai terlipat jadi satu baris.
// Yang selesai selagi dilihat tetap terbuka, supaya akhir ceritanya terbaca. Yang uangnya belum sampai juga tidak dilipat.
export function OrderCard({ order, isWorking, act }: { order: Order; isWorking: boolean; act: Act }) {
  const { code, status, demoSteps, refund } = order;
  const note = useRef<HTMLDivElement>(null);
  const isClosed = FINISHED.includes(status) && demoSteps.length === 0 && (!refund || refund.status === "succeeded");
  const [first] = useState({ status, isClosed });
  // Sekali tampil, kotak alatnya tidak pergi lagi. Isinya yang berganti, jadi yang sedang dilihat tidak melompat.
  const [hasTools, setHasTools] = useState(false);
  if (demoSteps.length > 0 && !hasTools) setHasTools(true);
  if (first.isClosed && isClosed) return <FoldedOrder {...order} />;

  // Tombol yang baru ditekan bisa hilang bersama fokusnya.
  const keepFocus = () => requestAnimationFrame(() => document.activeElement === document.body && note.current?.focus({ preventScroll: true }));
  return (
    <li>
      <div ref={note} tabIndex={-1} className="bg-kertas px-5 pt-4 pb-5 shadow-kertas @max-3xs:px-3">
        <p className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="font-extrabold">{code}</span>
          <OrderStatusLabel status={status} />
        </p>
        <Contents {...order}>
          <OrderPath status={status} isArriving={status === "delivered" && first.status !== "delivered"} />
        </Contents>
      </div>
      {(hasTools || demoSteps.length > 0) && <DemoTools code={code} status={status} steps={demoSteps} isWorking={isWorking} act={act} onPlayed={keepFocus} />}
    </li>
  );
}

const FoldedOrder = (order: Order) => (
  <li>
    <details className="group bg-kertas shadow-kertas">
      <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 px-4 py-2 @max-3xs:px-2 [&::-webkit-details-marker]:hidden">
        <span className="flex shrink-0 -space-x-4">
          {order.items.slice(0, 2).map(({ name }, index) => (
            <ProductArt key={index} name={name} className="size-10" />
          ))}
        </span>
        <span className="min-w-0 flex-1 basis-24">
          <span className="block leading-snug font-bold">{order.code}</span>
          <OrderStatusLabel status={order.status} />
          {order.refund && order.status !== "refunded" && <span className="block text-sm">{formatRupiah(order.refund.amountIdr)} dikembalikan</span>}
        </span>
        <ChevronDown size={20} strokeWidth={2} className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
      </summary>
      <div className="px-5 pb-5 @max-3xs:px-3">
        <Contents {...order} />
      </div>
    </details>
  </li>
);

// children: jalan pesanannya, tepat di atas kurirnya dan alat demonya.
const Contents = ({ items, discountPct, discountIdr, shippingCostIdr, totalIdr, refund, delivery, shipment, payUrl, followUpAt, children }: Order & { children?: ReactNode }) => (
  <>
    <dl className="mt-3 grid grid-cols-1 gap-1.5 border-t-[1.5px] border-garis pt-3">
      {items.map(({ name, qty, note, totalIdr: lineTotal }, index) => (
        <Line key={index} amountIdr={lineTotal} art={<ProductArt name={name} className="-my-1 size-11 shrink-0" />}>
          {`${qty} ${name}${note ? ` (${note})` : ""}`}
        </Line>
      ))}
      {discountIdr > 0 && <Line amountIdr={-discountIdr}>Diskon {discountPct}%</Line>}
      {delivery && <Line amountIdr={shippingCostIdr}>Ongkir {delivery}</Line>}
    </dl>
    <p className="mt-3 flex flex-wrap items-baseline gap-x-3 border-t-[1.5px] border-garis pt-2.5 font-bold">
      Total <span className="ml-auto text-2xl font-extrabold tracking-[-0.04em] @max-3xs:text-xl">{formatRupiah(totalIdr)}</span>
    </p>
    {/* Barangnya disebut, supaya yang dananya sudah kembali tidak ikut dikemas. */}
    {refund && (
      <dl className="mt-1 text-sm">
        <Line amountIdr={-refund.amountIdr}>{`${REFUND[refund.status]}: ${refund.goods}`}</Line>
      </dl>
    )}
    {children}
    {shipment && (
      <p className="mt-2 text-sm">
        {`Kurir ${shipment.courier}${isStandIn(shipment) ? " (simulasi)" : ""}, resi `}
        {shipment.waybill ? <span className="inline-block font-bold">{shipment.waybill}</span> : "menyusul"}
      </p>
    )}
    {followUpAt && <p className="mt-2 text-sm">{`Restu memeriksanya lagi ${followUpAt}.`}</p>}
    {payUrl && (
      <a href={payUrl} target="_blank" className="mt-1 -mb-2 inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4">
        Buka halaman bayar
      </a>
    )}
  </>
);

// Kurir sungguhan yang digantikan simulasi karena penyedianya mati. Kurir simulasi sudah menyebut dirinya simulasi.
const isStandIn = ({ courier, isSimulated }: NonNullable<Order["shipment"]>) => isSimulated && !courier.endsWith("(simulasi)");

const REFUND: Record<NonNullable<Order["refund"]>["status"], string> = {
  succeeded: "Dikembalikan",
  pending: "Sedang dikembalikan",
  failed: "Gagal dikembalikan, periksa di penyedianya",
};

// Nominalnya turun ke baris berikut bila hurufnya dibesarkan sampai tidak muat.
const Line = ({ amountIdr, art, children }: { amountIdr: number; art?: ReactNode; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3 text-sm">
    <dt className="flex min-w-0 flex-1 basis-32 items-center gap-2.5 text-pretty">
      {art}
      <span className="min-w-0">{children}</span>
    </dt>
    <dd className="ml-auto font-semibold tabular-nums">{formatRupiah(amountIdr)}</dd>
  </div>
);
