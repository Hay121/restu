import { ExternalLink } from "lucide-react";
import type { OrderView } from "@/domain/orders/detail";
import { courierName } from "@/lib/courier";
import { formatRupiah } from "@/lib/money";
import { formatWib } from "@/lib/time";
import { StoreEmblem } from "@/ui/art/scenes";
import { Amount } from "@/ui/paper/amount";
import { Ledger, LedgerLine } from "@/ui/paper/ledger";
import { GoodsRow } from "./goods";
import { Note, NoteLine } from "./note";

const REFUND_STATE = { pending: "sedang diproses", succeeded: "sudah dikirim", failed: "gagal dikirim" };

// Nota pesanan: barangnya seperti yang harus masuk ke dus, rincian harganya, totalnya, lalu uang yang sudah masuk dan yang
// kembali.
export function OrderNote({ order, storeName }: { order: OrderView; storeName?: string }) {
  const { createdAt, items, discountPct, discountIdr, shipping, shippingCostIdr, totalIdr } = order;
  return (
    <Note>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b-2 border-dashed border-meja pb-3">
        <h2 className="flex items-center gap-2.5 text-lg font-extrabold">
          <StoreEmblem className="size-9 shrink-0" /> Nota {storeName}
        </h2>
        <p className="text-sm text-tinta-2">{formatWib(createdAt)}</p>
      </div>
      <GoodsRow goods={items} most={6} className="justify-center pt-6 text-[min(7.5rem,27cqi)] [--tampak:0.55em]" />
      <Ledger className="text-base!">
        {items.map(({ id, name, qty, unitPriceIdr, note }) => (
          <LedgerLine
            key={id}
            qty={qty}
            label={<span className="font-bold">{name}</span>}
            detail={
              (qty > 1 || note) && (
                <span className="text-sm">
                  {qty > 1 && `@ ${formatRupiah(unitPriceIdr)}`}
                  {qty > 1 && note && ", "}
                  {note && <strong className="font-bold text-tinta">{note}</strong>}
                </span>
              )
            }
          >
            {formatRupiah(qty * unitPriceIdr)}
          </LedgerLine>
        ))}
        {discountIdr > 0 && (
          <LedgerLine hasQty label={`Diskon ${discountPct}%`}>
            {formatRupiah(-discountIdr)}
          </LedgerLine>
        )}
        {shipping && (
          <LedgerLine hasQty label={`Ongkir ${courierName(shipping)}`}>
            {formatRupiah(shippingCostIdr)}
          </LedgerLine>
        )}
      </Ledger>
      <p className="mt-4 flex flex-wrap items-end justify-between gap-x-3">
        <span className="text-lg font-bold">Total</span>
        <Amount text={formatRupiah(totalIdr)} className="ml-auto" />
      </p>
      <Money {...order} />
      <Bill {...order} />
    </Note>
  );
}

function Money({ payment, refund }: OrderView) {
  if (!payment?.paidAt && !refund) return null;
  return (
    <dl className="mt-4 grid gap-2 border-t-[1.5px] border-garis pt-3">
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
  );
}

// Yang masih perlu dilakukan untuk tagihannya. Kosong bila sudah dibayar dengan pembayaran sungguhan.
function Bill({ status, payment, expiresAt }: OrderView) {
  const isOpen = status === "awaiting_payment" && payment?.status === "pending";
  return (
    <div className="mt-3 text-sm text-tinta-2">
      {status === "draft" && <p>Belum ditagih. Restu menagih sesudah pelanggan setuju dengan totalnya.</p>}
      {isOpen && (
        <>
          <p>Belum dibayar{expiresAt && `, ditunggu sampai ${formatWib(expiresAt)}`}.</p>
          <a href={payment.url} target="_blank" className="tombol tombol-polos tombol-kecil my-3">
            Buka halaman bayar <ExternalLink size={18} strokeWidth={2} aria-hidden />
          </a>
        </>
      )}
      {payment?.isSimulated && <p>Pembayaran memakai simulasi. Tidak ada uang yang berpindah.</p>}
    </div>
  );
}
