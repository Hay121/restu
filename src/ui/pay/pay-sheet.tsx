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
      <p className="flex items-center justify-center gap-2 bg-tinta px-3 py-3 text-center text-[0.9375rem] leading-snug max-[23.5rem]:gap-1.5 max-[23.5rem]:px-2 max-[23.5rem]:text-sm font-extrabold text-kertas sm:text-lg">
        <FlaskConical size={22} strokeWidth={2} className="shrink-0" aria-hidden /> SIMULASI — bukan pembayaran sungguhan
      </p>
      <div className="mx-auto w-full max-w-md px-4 pt-5 pb-16 md:grid md:max-w-4xl md:grid-cols-[1.15fr_1fr] md:items-start md:gap-9 md:pt-7">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <StoreEmblem className="size-14 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-xl leading-tight font-extrabold sm:text-2xl">Tagihan {bill.storeName}</h1>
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
    <div className="mt-4 bayang-kertas md:mt-5">
      <div className="@container tepi-nota bg-salinan px-5 pt-3 pb-9">
        {goods.length > 0 && (
          <Ledger className="border-t-0! [&>div]:border-tinta/20">
            {goods.map(({ name, qty, note, totalIdr }) => (
              <LedgerLine
                key={`${name} ${note}`}
                label={
                  <span className="flex items-center gap-3">
                    <ProductArt name={name} className="size-[48px] shrink-0" />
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
        <p className="mt-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-lg font-bold">Total</span>
          <Amount text={formatRupiah(amountIdr)} className="ml-auto" />
        </p>
        {status === "paid" && <PaidStamp />}
      </div>
    </div>
  );
}

// Di ponsel tombolnya lebih dulu, supaya terlihat tanpa menggulung dan QR contohnya tidak disangka harus dipindai.
const PayBox = ({ providerRef }: { providerRef: string }) => (
  <form action="/api/demo/simulate" method="post" className="mt-6 flex flex-col gap-5 bg-kertas p-5 shadow-kertas md:mt-[4.75rem] md:gap-4 md:text-center">
    <input type="hidden" name="ref" value={providerRef} />
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 max-md:order-last md:flex-col">
      <div className="max-w-full border-[3px] border-tinta p-1.5 text-center md:p-2">
        <SampleQr className="size-28 max-w-full md:size-44" />
        <p className="mt-1.5 bg-tinta px-2 py-1 text-sm font-extrabold text-kertas md:mt-2">QR contoh</p>
      </div>
      <p className="min-w-0 grow basis-36 text-sm text-tinta-2 md:max-w-xs md:basis-auto">Di toko sungguhan, di sinilah kode pembayarannya. Yang ini tidak perlu dipindai.</p>
    </div>
    <div>
      <button className="tombol w-full text-lg">Bayar sekarang</button>
      <p className="mt-2 text-sm text-tinta-2">Tidak ada uang yang berpindah. Tombol ini hanya menandai pesanannya lunas.</p>
    </div>
  </form>
);

const Outcome = ({ isPaid }: { isPaid: boolean }) => (
  <div className="mt-4 md:mt-[4.75rem] md:bg-kertas md:p-5 md:shadow-kertas">
    <p className="text-xl leading-snug font-extrabold">{isPaid ? "Sudah lunas. Terima kasih!" : "Tagihan ini sudah diganti atau dibatalkan, jadi tidak bisa dibayar lagi."}</p>
    <Link href="/demo" className="tombol mt-3 w-full text-lg md:mt-4">
      Kembali ke Panggung Demo
    </Link>
    {isPaid && <p className="mt-3 text-sm">Kabar berikutnya menyusul di obrolan.</p>}
  </div>
);

// Tintanya bukan hijau: hijau hanya untuk yang direstui pemilik (PRD §7.3).
const PaidStamp = () => (
  <svg viewBox="0 0 230 96" className="mx-auto mt-3 -mb-3 block w-44 max-w-full -rotate-6 md:w-52 overflow-visible font-sans font-extrabold mix-blend-multiply motion-safe:animate-cap" aria-hidden>
    <g filter="url(#tinta-cap)" fill="none" stroke="currentColor">
      <rect x="5" y="5" width="220" height="86" rx="12" strokeWidth="7" />
      <text x="115" y="67" textAnchor="middle" fontSize="54" letterSpacing="5" fill="currentColor" stroke="none">
        LUNAS
      </text>
    </g>
  </svg>
);
