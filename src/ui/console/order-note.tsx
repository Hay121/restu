import type { OrderView } from "@/domain/orders/detail";
import { formatRupiah } from "@/lib/money";
import { formatWib } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { Note, NoteLine } from "./note";

const RULE = "mt-3 border-t border-dashed border-garis-kuat pt-3";
const REFUND_STATE = { pending: "sedang diproses", succeeded: "sudah dikirim", failed: "gagal dikirim" };
const NOT_SENT = "Pesanan ini tidak dikirim.";
const SHIPMENT_STATE = { booked: "Menunggu dijemput kurir", in_transit: "Dalam perjalanan", delivered: "Sudah sampai", cancelled: "Pengiriman dibatalkan" };

// Rincian harga sebagai nota: barang, potongan, ongkir, total, lalu uang yang sudah masuk dan yang kembali.
export function OrderNote({ order }: { order: OrderView }) {
  const { status, createdAt, items, discountPct, discountIdr, shipping, shippingCostIdr, totalIdr, payment, refund } = order;
  return (
    <Note>
      <p className="flex flex-wrap items-center justify-between gap-x-3">
        <OrderStatusLabel status={status} />
        <span className="text-sm text-tinta-2">{formatWib(createdAt)}</span>
      </p>
      <dl className={`grid gap-1 ${RULE}`}>
        {items.map(({ id, name, qty, unitPriceIdr, note }) => (
          <NoteLine key={id} label={`${qty} ${name}`} detail={[qty > 1 && `@ ${formatRupiah(unitPriceIdr)}`, note].filter(Boolean).join(", ")}>
            {formatRupiah(qty * unitPriceIdr)}
          </NoteLine>
        ))}
        {discountIdr > 0 && <NoteLine label={`Diskon ${discountPct}%`}>{formatRupiah(-discountIdr)}</NoteLine>}
        {shipping && <NoteLine label={`Ongkir ${shipping.courier} ${shipping.service}`}>{formatRupiah(shippingCostIdr)}</NoteLine>}
      </dl>
      <dl className={`grid gap-1 ${RULE}`}>
        <NoteLine label="Total" isMain>
          {formatRupiah(totalIdr)}
        </NoteLine>
        {payment?.paidAt && (
          <NoteLine label="Dibayar" detail={`${formatWib(payment.paidAt)}${payment.isManual ? ", dicatat manual atas konfirmasimu" : ""}`}>
            {formatRupiah(payment.amountIdr)}
          </NoteLine>
        )}
        {refund && (
          <NoteLine
            label="Dikembalikan"
            detail={
              <>
                <span className="block">Barang: {refund.goods}</span>
                <span className="block">Alasan: {refund.reason}</span>
                Dananya {payment?.isManual ? "kamu kirim sendiri lewat transfer" : REFUND_STATE[refund.status]}.
              </>
            }
          >
            {formatRupiah(-refund.amountIdr)}
          </NoteLine>
        )}
      </dl>
      <Bill {...order} />
    </Note>
  );
}

// Yang masih perlu dilakukan untuk tagihannya. Kosong bila sudah dibayar dengan pembayaran sungguhan.
function Bill({ status, payment, expiresAt }: OrderView) {
  const isOpen = status === "awaiting_payment" && payment?.status === "pending";
  return (
    <div className="mt-2 text-sm text-tinta-2">
      {status === "draft" && <p>Belum ditagih. Restu menagih sesudah pelanggan setuju dengan totalnya.</p>}
      {isOpen && (
        <>
          <p>Belum dibayar{expiresAt && `, ditunggu sampai ${formatWib(expiresAt)}`}.</p>
          <a href={payment.url} target="_blank" className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">
            Buka halaman bayar
          </a>
        </>
      )}
      {payment?.isSimulated && <p>Pembayaran memakai simulasi. Tidak ada uang yang berpindah.</p>}
    </div>
  );
}

// Alamat tujuan, lalu resi dan keadaannya begitu paketnya dikirim.
export function DeliveryNote({ order: { status, customer, shipping, shipment } }: { order: OrderView }) {
  const isOver = status === "cancelled" || status === "refunded";
  if (!shipping) return <p className="mt-2 text-tinta-2">{isOver ? NOT_SENT : "Alamatnya belum ada. Restu menanyakannya sebelum menagih."}</p>;
  const { recipient, address } = shipping;
  return (
    <div className="mt-2 grid gap-2">
      <address className="not-italic">
        <span className="font-semibold">{recipient ?? customer.name}</span>
        {customer.phone && <span className="block tabular-nums">{customer.phone}</span>}
        <span className="block">
          {address.street}, {address.city} {address.postalCode}
        </span>
      </address>
      {shipment ? (
        <p>
          <span className="block font-semibold">{shipment.note ?? SHIPMENT_STATE[shipment.status]}</span>
          Kurir {shipment.courier} {shipment.service}, resi {shipment.waybill ? <span className="whitespace-nowrap tabular-nums">{shipment.waybill}</span> : "menyusul"}
        </p>
      ) : (
        <p>{isOver ? NOT_SENT : `Belum dikirim. Kurirnya ${shipping.courier} ${shipping.service}.`}</p>
      )}
      {shipment?.isSimulated && <p className="text-sm text-tinta-2">Pengiriman memakai simulasi. Tidak ada kurir yang dipesan.</p>}
    </div>
  );
}
