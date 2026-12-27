import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { withTenant } from "@/db/tenant";
import { findSimulatedBill } from "@/domain/payments/simulate";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { MessagePage } from "@/ui/message-page";
import { PaySheet } from "@/ui/pay/pay-sheet";

export const metadata: Metadata = { title: "Bayar (simulasi)" };

// Pengganti halaman bayar penyedia. Hanya bisa dibuka dari peramban yang memiliki toko demonya.
export default async function PayPage({ params }: PageProps<"/bayar/[ref]">) {
  const { ref } = await params;
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const bill = session && (await withTenant(session.tenantId, (tx) => findSimulatedBill(tx, ref)));
  if (bill) return <PaySheet bill={bill} providerRef={ref} />;
  return (
    <MessagePage title="Tagihan tidak ditemukan" text="Tautan ini hanya bisa dibuka di peramban yang membuat toko demonya, selama tokonya masih berlaku.">
      <Link href="/demo" className="tombol w-full text-lg sm:w-auto sm:px-9">
        Kembali ke Panggung Demo
      </Link>
    </MessagePage>
  );
}
