import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readOrder } from "@/domain/orders/detail";
import { Avatar } from "@/ui/avatar";
import { DeliveryNote } from "@/ui/console/delivery-note";
import { ConsoleLink } from "@/ui/console/link";
import { OrderJourney } from "@/ui/console/order-journey";
import { OrderNote } from "@/ui/console/order-note";
import { PACKING } from "@/ui/console/order-groups";
import { stepsOf, TASKS } from "@/ui/console/order-steps";
import { OrderTimeline } from "@/ui/console/order-timeline";
import { Page, Section } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../../open-console";

export const metadata: Metadata = { title: "Rincian pesanan" };

// Satu pesanan (PRD §7.5 S5): sampai di mana, notanya, tujuan pengirimannya, dan siapa yang melakukan tiap langkahnya.
export default async function OrderPage({ params }: PageProps<"/pesanan/[kode]">) {
  const { kode } = await params;
  const now = new Date();
  const opened = await readPage((tx) => readOrder(tx, decodeURIComponent(kode)));
  if (!opened) return <NoStore />;
  const { store, content: order } = opened;
  if (!order) notFound();
  const { code, status, customer, conversationId, timeline, followUp } = order;
  const task = TASKS[status];
  const note = (
    <section key="nota" className="@4xl:col-start-1 @4xl:row-span-2 @4xl:row-start-1">
      <OrderNote order={order} storeName={store.name} />
    </section>
  );
  const delivery = (
    <Section key="pengiriman" title="Pengiriman">
      <DeliveryNote order={order} />
    </Section>
  );
  return (
    <Page
      title={code}
      back={{ href: "/pesanan", label: "Pesanan" }}
      note={
        <p className="flex items-center gap-2.5 text-lg font-bold">
          <Avatar name={customer.name} size="s" /> {customer.name}
        </p>
      }
      action={
        conversationId && (
          <ConsoleLink href={`/percakapan/${conversationId}`} className="tombol tombol-polos tombol-kecil">
            <MessageCircle size={18} strokeWidth={2} aria-hidden /> Buka chatnya
          </ConsoleLink>
        )
      }
    >
      <OrderJourney steps={stepsOf(order)} now={now} />
      {task && <p className="mt-6 text-lg font-bold">{task}</p>}
      {/* Selama barangnya harus dikemas, yang dicari pemilik di ponsel alamatnya. Di laptop keduanya berdampingan. */}
      <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 @4xl:grid-cols-[1.1fr_1fr] @4xl:grid-rows-[auto_1fr] @4xl:items-start">
        {PACKING.statuses.includes(status) ? [delivery, note] : [note, delivery]}
        <Section title="Perjalanan pesanan">
          <OrderTimeline events={timeline} followUp={followUp} />
        </Section>
      </div>
    </Page>
  );
}
