import type { OrderView } from "@/domain/orders/detail";
import { courierName } from "@/lib/courier";
import { CopyText } from "./copy-text";

const NOT_SENT = "Pesanan ini tidak dikirim.";
const SHIPMENT_STATE = { booked: "Menunggu dijemput kurir", in_transit: "Dalam perjalanan", delivered: "Sudah sampai", cancelled: "Pengiriman dibatalkan" };

// Salinan merah muda untuk pengirimannya: alamat tujuan, lalu resi dan keadaannya begitu paketnya dikirim.
export function DeliveryNote({ order: { status, customer, shipping, shipment } }: { order: OrderView }) {
  const isOver = status === "cancelled" || status === "refunded";
  if (!shipping) return <p className="mt-2 font-semibold">{isOver ? NOT_SENT : "Alamatnya belum ada. Restu menanyakannya sebelum menagih."}</p>;
  const { recipient, address } = shipping;
  const name = recipient ?? customer.name;
  const place = `${address.street}, ${address.city} ${address.postalCode}`;
  return (
    <div className="mt-3 bayang-kertas">
      <div className="tepi-nota bg-salinan px-5 pt-4 pb-8 @max-3xs:px-3">
        <div className="flex items-start justify-between gap-3 @max-3xs:flex-col">
          <address className="min-w-0 not-italic">
            <span className="block text-xl leading-tight font-extrabold wrap-anywhere">{name}</span>
            {customer.phone && <span className="mt-1 block tabular-nums">{customer.phone}</span>}
            <span className="block">{place}</span>
          </address>
          <CopyText isIconOnly label="alamat" text={[name, customer.phone, place].filter(Boolean).join("\n")} />
        </div>
        <div className="mt-4 border-t-2 border-dashed border-tinta/30 pt-3">
          {shipment ? (
            <p>
              <span className="block text-lg font-extrabold">{shipment.note ?? SHIPMENT_STATE[shipment.status]}</span>
              Kurir {courierName(shipment)}, resi {shipment.waybill ? <CopyText label="nomor resi" text={shipment.waybill} /> : "menyusul"}
            </p>
          ) : (
            <p className="font-semibold">{isOver ? NOT_SENT : `Belum dikirim. Kurirnya ${courierName(shipping)}.`}</p>
          )}
          {shipment?.isSimulated && <p className="mt-2 text-sm">Pengiriman memakai simulasi. Tidak ada kurir yang datang.</p>}
        </div>
      </div>
    </div>
  );
}
