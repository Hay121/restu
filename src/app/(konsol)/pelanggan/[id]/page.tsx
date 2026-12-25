import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readCustomer } from "@/domain/customers/list";
import { BlockButton } from "@/ui/console/block-button";
import { BlockedMark } from "@/ui/console/blocked-mark";
import { CustomerNote } from "@/ui/console/customer-note";
import { TextLink } from "@/ui/console/link";
import { OrderRows } from "@/ui/console/order-rows";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { isId, readPage } from "../../open-console";

export const metadata: Metadata = { title: "Profil pelanggan" };

// Satu pelanggan (PRD §7.5 S10): kontak, belanja, dan semua pesanannya.
export default async function CustomerPage({ params }: PageProps<"/pelanggan/[id]">) {
  const { id } = await params;
  const now = new Date();
  const opened = await readPage(async (tx) => (isId(id) ? readCustomer(tx, id) : null));
  if (!opened) return <NoStore />;
  const customer = opened.content;
  if (!customer) notFound();

  const { name, isBlocked, conversationId, orders } = customer;
  return (
    <Page title={name} back={{ href: "/pelanggan", label: "Pelanggan" }} action={<BlockButton customer={customer} />} note={isBlocked && <BlockedMark />}>
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-8 @2xl:grid-cols-[21rem_minmax(0,1fr)] @2xl:items-start">
        <div>
          <CustomerNote customer={customer} />
          {conversationId && <TextLink href={`/percakapan/${conversationId}`}>{`Buka percakapan ${name}`}</TextLink>}
        </div>
        <section>
          <h2 className="text-lg font-bold">Riwayat pesanan</h2>
          {orders.length > 0 ? <OrderRows orders={orders} now={now} isOneCustomer /> : <EmptyState text="Belum pernah memesan." />}
        </section>
      </div>
    </Page>
  );
}
