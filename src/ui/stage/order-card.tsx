"use client";

import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import { OrderStatusLabel } from "@/ui/order-status";
import { Problem } from "@/ui/problem";
import { useAction, type Act } from "@/ui/use-action";

type Order = StageView["orders"][number];

export function OrderCard({ order, act }: { order: Order; act: Act }) {
  const { code, status, items, totalIdr, refund, delivery, shipment, payUrl, followUpAt, demoSteps } = order;
  return (
    <li className="rounded-m border border-garis bg-permukaan p-4">
      <p className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="font-semibold">{code}</span>
        <OrderStatusLabel status={status} />
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-1 text-sm">
        {items.map(({ name, qty, note, totalIdr: lineTotal }, index) => (
          <Line key={index} label={`${qty} ${name}${note ? ` (${note})` : ""}`} amountIdr={lineTotal} />
        ))}
        {order.discountIdr > 0 && <Line label={`Diskon ${order.discountPct}%`} amountIdr={-order.discountIdr} />}
        {delivery && <Line label={`Ongkir ${delivery}`} amountIdr={order.shippingCostIdr} />}
      </dl>
      <p className="mt-2 flex flex-wrap gap-x-3 border-t border-garis pt-2 font-semibold">
        Total <span className="ml-auto tabular-nums">{formatRupiah(totalIdr)}</span>
      </p>
      {/* Barangnya disebut, supaya yang dananya sudah kembali tidak ikut dikemas. */}
      {refund && (
        <dl className="mt-1 text-sm">
          <Line label={`${REFUND[refund.status]}: ${refund.goods}`} amountIdr={-refund.amountIdr} />
        </dl>
      )}
      {shipment && (
        <p className="mt-2 text-sm text-pretty">
          {`Kurir ${shipment.courier}${isStandIn(shipment) ? " (simulasi)" : ""}, resi `}
          {shipment.waybill ? <span className="font-semibold whitespace-nowrap">{shipment.waybill}</span> : "menyusul"}
        </p>
      )}
      {followUpAt && <p className="mt-2 text-sm text-pretty text-tinta-2">{`Restu memeriksanya lagi ${followUpAt}.`}</p>}
      {payUrl && (
        <a href={payUrl} target="_blank" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
          Buka halaman bayar
        </a>
      )}
      {demoSteps.length > 0 && <DemoTools code={code} steps={demoSteps} act={act} />}
    </li>
  );
}

// Kurir sungguhan yang digantikan simulasi karena penyedianya mati. Kurir simulasi sudah menyebut dirinya simulasi.
const isStandIn = ({ courier, isSimulated }: NonNullable<Order["shipment"]>) => isSimulated && !courier.startsWith("simulasi");

const REFUND: Record<NonNullable<Order["refund"]>["status"], string> = {
  succeeded: "Dikembalikan",
  pending: "Sedang dikembalikan",
  failed: "Gagal dikembalikan, periksa di penyedianya",
};

// Nominalnya turun ke baris berikut bila hurufnya dibesarkan sampai tidak muat.
const Line = ({ label, amountIdr }: { label: string; amountIdr: number }) => (
  <div className="flex flex-wrap gap-x-3">
    <dt className="min-w-0 flex-1 basis-20 text-pretty text-tinta-2">{label}</dt>
    <dd className="ml-auto tabular-nums">{formatRupiah(amountIdr)}</dd>
  </div>
);

const STEP: Record<Order["demoSteps"][number], string> = {
  pay: "Pelanggan membayar",
  in_transit: "Kurir membawa paketnya",
  delivered: "Paketnya sampai",
  cancelled: "Kurir batal",
  follow_up: "Waktu tindak lanjut tiba",
};

// Yang di dunia nyata terjadi di luar toko. Garisnya putus-putus, supaya jelas ini bukan tombol milik pemilik toko.
function DemoTools({ code, steps, act }: { code: string; steps: Order["demoSteps"]; act: Act }) {
  const { isSending, problem, run } = useAction();
  return (
    <div role="group" aria-label={`Alat demo untuk ${code}`} className="mt-3 rounded-m border border-dashed border-garis-kuat p-3">
      <p className="text-sm text-tinta-2">Alat demo: tekan untuk memainkan kejadiannya.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {steps.map((step) => (
          <button
            key={step}
            type="button"
            aria-disabled={isSending}
            onClick={() => run(() => act("demo/step", { orderCode: code, step }))}
            className="min-h-11 grow cursor-pointer rounded-m border border-garis-kuat px-4 text-sm font-semibold hover:bg-manual-lembut aria-disabled:cursor-default aria-disabled:opacity-60"
          >
            {STEP[step]}
          </button>
        ))}
      </div>
      <Problem text={problem} />
    </div>
  );
}
