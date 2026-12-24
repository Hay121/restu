import type { Metadata } from "next";
import { ORDER_STATUSES } from "@/db/schema";
import { countOrders, listStoreOrders } from "@/domain/orders/list";
import { TextLink } from "@/ui/console/link";
import { OrderRows } from "@/ui/console/order-rows";
import { EmptyState, Page } from "@/ui/console/page";
import { Tabs } from "@/ui/console/tabs";
import { NoStore } from "@/ui/no-store";
import { orderStatusLabel } from "@/ui/order-status";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Pesanan" };

// Daftar pesanan (PRD §7.5 S5). Saringannya hanya status yang ada pesanannya, ditambah yang sedang dipilih.
export default async function OrdersPage({ searchParams }: PageProps<"/pesanan">) {
  const { status: asked } = await searchParams;
  const status = ORDER_STATUSES.find((known) => known === asked) ?? null;
  const now = new Date();
  const opened = await readPage(async (tx) => ({ totals: await countOrders(tx), orders: await listStoreOrders(tx, status) }));
  if (!opened) return <NoStore />;

  const { totals, orders } = opened.content;
  const shown = ORDER_STATUSES.filter((known) => known === status || totals.some((row) => row.status === known));
  const countOf = (known: string) => totals.find((row) => row.status === known)?.total ?? 0;
  return (
    <Page title="Pesanan">
      <Tabs
        label="Saring pesanan"
        tabs={[
          { href: "/pesanan", label: `Semua ${totals.reduce((sum, { total }) => sum + total, 0)}`, isCurrent: status === null },
          ...shown.map((known) => ({ href: `/pesanan?status=${known}`, label: `${orderStatusLabel(known)} ${countOf(known)}`, isCurrent: status === known })),
        ]}
      />
      {orders.length > 0 ? (
        <OrderRows orders={orders} now={now} />
      ) : status ? (
        <EmptyState text={`Tidak ada pesanan dengan status ${orderStatusLabel(status).toLowerCase()}.`}>
          <TextLink href="/pesanan">Lihat semua pesanan</TextLink>
        </EmptyState>
      ) : (
        <EmptyState text="Belum ada pesanan. Restu membuatkan drafnya begitu ada pelanggan yang memesan lewat chat.">
          <TextLink href="/demo">Coba pesan sebagai pelanggan</TextLink>
        </EmptyState>
      )}
    </Page>
  );
}
