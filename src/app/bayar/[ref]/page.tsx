import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { withTenant } from "@/db/tenant";
import { findSimulatedBill } from "@/domain/payments/simulate";
import { formatRupiah } from "@/lib/money";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { MessagePage } from "@/ui/message-page";

export const metadata: Metadata = { title: "Bayar (simulasi)" };

const button = "inline-flex min-h-13 items-center justify-center rounded-m bg-tinta px-8 text-lg font-semibold text-kertas hover:bg-tinta/90";

// Pengganti halaman bayar penyedia. Hanya bisa dibuka dari peramban yang memiliki toko demonya.
export default async function PayPage({ params }: PageProps<"/bayar/[ref]">) {
  const { ref } = await params;
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const bill = session && (await withTenant(session.tenantId, (tx) => findSimulatedBill(tx, ref)));
  if (!bill) {
    return (
      <MessagePage title="Tagihan tidak ditemukan" text="Tautan ini hanya bisa dibuka di peramban yang membuat toko demonya, selama tokonya masih berlaku.">
        <BackToDemo />
      </MessagePage>
    );
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 pt-8 pb-16">
      <p className="rounded-m border-2 border-tinta px-4 py-3 text-center text-lg font-bold">SIMULASI — bukan pembayaran sungguhan</p>
      <h1 className="mt-8 text-2xl font-bold">Tagihan {bill.storeName}</h1>
      <dl className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
        <Row name="Pesanan" value={bill.orderCode} />
        <Row name="Total" value={formatRupiah(bill.amountIdr)} />
      </dl>
      <Outcome status={bill.status} providerRef={ref} />
    </main>
  );
}

const Row = ({ name, value }: { name: string; value: string }) => (
  <div className="flex flex-wrap justify-between gap-x-4 px-4 py-3">
    <dt className="text-tinta-2">{name}</dt>
    <dd className="font-semibold tabular-nums">{value}</dd>
  </div>
);

function Outcome({ status, providerRef }: { status: string; providerRef: string }) {
  if (status === "pending") {
    return (
      <form action="/api/demo/simulate" method="post" className="mt-6">
        <input type="hidden" name="ref" value={providerRef} />
        <button className={`${button} w-full cursor-pointer`}>Bayar sekarang</button>
        <p className="mt-3 text-sm text-tinta-2">Tidak ada uang yang berpindah. Tombol ini hanya menandai pesanannya lunas.</p>
      </form>
    );
  }
  return (
    <div className="mt-6 grid gap-6">
      <p className="text-lg">
        {status === "paid" ? "Sudah lunas. Terima kasih!" : "Tagihan ini sudah diganti atau dibatalkan, jadi tidak bisa dibayar lagi."}
      </p>
      <BackToDemo />
    </div>
  );
}

const BackToDemo = () => (
  <Link href="/demo" className={button}>
    Kembali ke Panggung Demo
  </Link>
);
