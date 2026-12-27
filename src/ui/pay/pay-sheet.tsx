import { FlaskConical } from "lucide-react";
import Link from "next/link";
import type { findSimulatedBill } from "@/domain/payments/simulate";
import { formatRupiah } from "@/lib/money";
import { ProductArt } from "@/ui/art/product-art";
import { StoreEmblem } from "@/ui/art/scenes";
import { Amount } from "@/ui/paper/amount";
import { Ledger, LedgerLine } from "@/ui/paper/ledger";
import { SampleQr } from "./sample-qr";

type Bill = NonNullable<Awaited<ReturnType<typeof findSimulatedBill>>>;

// Halaman bayar tiruan (PRD §7.5 S14), dilihat pelanggan: salinan merah muda dari nota tokonya, lalu cara membayarnya.
export function PaySheet({ bill, providerRef }: { bill: Bill; providerRef: string }) {
  const isPending = bill.status === "pending";
  return (
    <main className="grow">
      <p className="flex items-center justify-center gap-2.5 bg-tinta px-4 py-3 text-center text-lg leading-snug font-extrabold text-kertas">
        <FlaskConical size={22} strokeWidth={2} className="shrink-0" aria-hidden /> SIMULASI — bukan pembayaran sungguhan
      </p>
      <div className={`mx-auto w-full px-4 pt-7 pb-16 ${isPending ? "max-w-md md:grid md:max-w-4xl md:grid-cols-[1.15fr_1fr] md:items-start md:gap-9" : "max-w-md"}`}>
        <div>
          <div className="flex items-center gap-3">
            <StoreEmblem className="size-14 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold">Tagihan {bill.storeName}</h1>
              <p className="font-semibold">Pesanan {bill.orderCode}</p>
            </div>
          </div>
          <Receipt {...bill} />
        </div>
        {isPending ? <PayBox providerRef={providerRef} /> : <Outcome isPaid={bill.status === "paid"} />}
      </div>
    </main>
  );
}

function Receipt({ goods, discountPct, discountIdr, shippingCostIdr, delivery, amountIdr, status }: Bill) {
  return (
    <div className="mt-5 bayang-kertas">
      <div className="@container tepi-nota bg-salinan px-5 pt-3 pb-9">
        {goods.length > 0 && (
          <Ledger className="border-t-0! [&>div]:border-tinta/20">
            {goods.map(({ name, qty, note, totalIdr }) => (
              <LedgerLine
                key={`${name} ${note}`}
                label={
                  <span className="flex items-center gap-3">
                    <ProductArt name={name} className="size-12 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-base font-bold text-balance">
                        {qty} {name}
                      </span>
                      {note}
                    </span>
                  </span>
                }
              >
                <span className="block py-3 text-base">{formatRupiah(totalIdr)}</span>
              </LedgerLine>
            ))}
            {discountIdr > 0 && <LedgerLine label={`Diskon ${discountPct}%`}>{formatRupiah(-discountIdr)}</LedgerLine>}
            {delivery && (
              <LedgerLine label="Ongkir" detail={<span className="text-tinta">{delivery}</span>}>
                {formatRupiah(shippingCostIdr)}
              </LedgerLine>
            )}
          </Ledger>
        )}
        <p className="mt-4 flex items-baseline justify-between gap-3">
          <span className="text-lg font-bold">Total</span>
          <Amount text={formatRupiah(amountIdr)} />
        </p>
        {status === "paid" && <PaidStamp />}
      </div>
    </div>
  );
}

const PayBox = ({ providerRef }: { providerRef: string }) => (
  <form action="/api/demo/simulate" method="post" className="mt-8 bg-kertas p-5 text-center shadow-kertas md:mt-[4.75rem]">
    <input type="hidden" name="ref" value={providerRef} />
    <div className="mx-auto w-fit border-[3px] border-tinta p-2">
      <SampleQr className="size-44" />
      <p className="mt-2 bg-tinta px-3 py-1 text-sm font-extrabold text-kertas">QR contoh</p>
    </div>
    <p className="mx-auto mt-3 max-w-xs text-sm text-tinta-2">Di toko sungguhan, di sinilah kode pembayarannya. Yang ini tidak perlu dipindai.</p>
    <button className="tombol mt-4 w-full text-lg">Bayar sekarang</button>
    <p className="mt-2 text-sm text-tinta-2">Tidak ada uang yang berpindah. Tombol ini hanya menandai pesanannya lunas.</p>
  </form>
);

const Outcome = ({ isPaid }: { isPaid: boolean }) => (
  <div className="mt-6">
    <p className="text-xl font-extrabold">{isPaid ? "Sudah lunas. Terima kasih!" : "Tagihan ini sudah diganti atau dibatalkan, jadi tidak bisa dibayar lagi."}</p>
    <Link href="/demo" className="tombol mt-5 w-full text-lg">
      Kembali ke Panggung Demo
    </Link>
  </div>
);

// Tintanya bukan hijau: hijau hanya untuk yang direstui pemilik (PRD §7.3).
const PaidStamp = () => (
  <svg viewBox="0 0 230 96" className="mx-auto mt-4 -mb-2 block w-52 -rotate-6 overflow-visible font-sans font-extrabold mix-blend-multiply motion-safe:animate-cap" aria-hidden>
    <g filter="url(#tinta-cap)" fill="none" stroke="currentColor">
      <rect x="5" y="5" width="220" height="86" rx="12" strokeWidth="7" />
      <text x="115" y="67" textAnchor="middle" fontSize="54" letterSpacing="5" fill="currentColor" stroke="none">
        LUNAS
      </text>
    </g>
  </svg>
);
