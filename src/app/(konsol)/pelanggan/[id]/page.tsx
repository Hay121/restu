import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readCustomer } from "@/domain/customers/list";
import { BlankNote } from "@/ui/art/scenes";
import { BlockButton } from "@/ui/console/block-button";
import { BlockedMark } from "@/ui/console/blocked-mark";
import { CustomerNote } from "@/ui/console/customer-note";
import { ConsoleLink } from "@/ui/console/link";
import { OrderSlip } from "@/ui/console/order-slip";
import { EmptyState, Page, Section } from "@/ui/console/page";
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
    <Page title={name} back={{ href: "/pelanggan", label: "Pelanggan" }} note={isBlocked && <BlockedMark isOnDesk />}>
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-8 @2xl:grid-cols-[21rem_minmax(0,1fr)] @2xl:grid-rows-[auto_1fr]">
        <CustomerNote customer={customer}>
          {conversationId && (
            <ConsoleLink href={`/percakapan/${conversationId}`} className="tombol mt-5 w-full">
              <MessageCircle size={20} strokeWidth={2} aria-hidden /> Buka chatnya
            </ConsoleLink>
          )}
        </CustomerNote>
        <div className="@2xl:row-span-2">
          <Section title="Riwayat pesanan">
            {orders.length > 0 ? (
              <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
                {orders.map((order) => (
                  <OrderSlip key={order.code} {...order} now={now} />
                ))}
              </ul>
            ) : (
              <EmptyState scene={BlankNote} text="Belum pernah memesan." />
            )}
          </Section>
        </div>
        <BlockButton customer={customer} />
      </div>
    </Page>
  );
}
