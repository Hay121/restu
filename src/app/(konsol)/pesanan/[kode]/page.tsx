import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readOrder } from "@/domain/orders/detail";
import { formatWib } from "@/lib/time";
import { TextLink } from "@/ui/console/link";
import { DeliveryNote, OrderNote } from "@/ui/console/order-note";
import { OrderTimeline } from "@/ui/console/order-timeline";
import { Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../../open-console";

export const metadata: Metadata = { title: "Rincian pesanan" };

// Satu pesanan (PRD §7.5 S5): notanya, tujuan pengirimannya, dan siapa yang melakukan tiap langkahnya.
export default async function OrderPage({ params }: PageProps<"/pesanan/[kode]">) {
  const { kode } = await params;
  const opened = await readPage((tx) => readOrder(tx, decodeURIComponent(kode)));
  if (!opened) return <NoStore />;
  const order = opened.content;
  if (!order) notFound();
  return (
    <Page title={order.code} back={{ href: "/pesanan", label: "Pesanan" }} note={<p className="text-lg text-tinta-2">{order.customer.name}</p>}>
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-8 @2xl:grid-cols-2 @2xl:items-start">
        <OrderNote order={order} />
        <div className="grid gap-8">
          <section>
            <h2 className="text-lg font-bold">Pengiriman</h2>
            <DeliveryNote order={order} />
          </section>
          <section>
            <h2 className="text-lg font-bold">Perjalanan pesanan</h2>
            <OrderTimeline events={order.timeline} />
            {order.followUp && <p className="mt-3 text-sm text-pretty text-tinta-2">{`Restu memeriksanya lagi ${formatWib(order.followUp.at)}. Catatannya: ${order.followUp.note}`}</p>}
            {order.conversationId && <TextLink href={`/percakapan/${order.conversationId}`}>{`Buka percakapan ${order.customer.name}`}</TextLink>}
          </section>
        </div>
      </div>
    </Page>
  );
}
