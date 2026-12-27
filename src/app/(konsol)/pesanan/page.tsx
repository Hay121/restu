import type { Metadata } from "next";
import type { Tx } from "@/db/tenant";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { countOrders, listStoreOrders, type OrderRow } from "@/domain/orders/list";
import { BlankNote } from "@/ui/art/scenes";
import { ConsoleLink, TextLink } from "@/ui/console/link";
import { countIn, groupOf, hrefOf, ORDER_GROUPS, type OrderGroup } from "@/ui/console/order-groups";
import { OrderSection } from "@/ui/console/order-section";
import { EmptyState, Page } from "@/ui/console/page";
import { Tabs } from "@/ui/console/tabs";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Pesanan" };

const [{ text: BILLING_COMMAND }] = MISSION_TEMPLATES;

// Daftar pesanan (PRD §7.5 S5), dikelompokkan menurut siapa yang harus berbuat sesuatu.
export default async function OrdersPage({ searchParams }: PageProps<"/pesanan">) {
  const asked = groupOf((await searchParams).status);
  const now = new Date();
  const opened = await readPage(async (tx) => ({ totals: await countOrders(tx), orders: await readOrders(tx, asked) }));
  if (!opened) return <NoStore />;

  const { store, content: { totals, orders } } = opened;
  const all = totals.reduce((sum, { total }) => sum + total, 0);
  const filled = ORDER_GROUPS.filter((group) => group === asked || countIn(group, totals) > 0);
  const only = asked ?? (filled.length === 1 ? filled[0] : null); // Satu kelompok saja memakai seluruh lebarnya.
  const section = (group: OrderGroup) => (
    <OrderSection key={group.title} group={group} orders={orders} total={countIn(group, totals)} isAlone={Boolean(only)} now={now} storeSlug={store.slug} billingCommand={BILLING_COMMAND} />
  );
  return (
    <Page title="Pesanan">
      {all > 0 && (
        <Tabs
          label="Saring pesanan"
          tabs={[
            { href: "/pesanan", label: "Semua", total: all, isCurrent: asked === null },
            ...filled.map((group) => ({ href: hrefOf(group), label: group.tab, total: countIn(group, totals), isCurrent: group === asked })),
          ]}
        />
      )}
      {orders.length === 0 ? (
        <Nothing asked={all > 0 ? asked : null} />
      ) : only ? (
        <div className="mt-7">{section(only)}</div>
      ) : (
        // Di laptop yang masih perlu diurus di kiri, yang tinggal ditunggu dan yang selesai di kanan.
        <div className="mt-7 grid grid-cols-1 gap-8 @4xl:grid-cols-2 @4xl:items-start">
          <div className="grid min-w-0 grid-cols-1 gap-8">{filled.slice(0, 2).map(section)}</div>
          <div className="grid min-w-0 grid-cols-1 gap-8">{filled.slice(2).map(section)}</div>
        </div>
      )}
    </Page>
  );
}

// Tanpa saringan, seratus yang terbaru. Dengan saringan, semua status di kelompoknya, terbaru di atas.
async function readOrders(tx: Tx, group: OrderGroup | null): Promise<OrderRow[]> {
  if (!group) return listStoreOrders(tx, null);
  const rows: OrderRow[] = [];
  for (const status of group.statuses) rows.push(...(await listStoreOrders(tx, status)));
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

const Nothing = ({ asked }: { asked: OrderGroup | null }) =>
  asked ? (
    <EmptyState text={asked.empty} scene={BlankNote}>
      <TextLink href="/pesanan">Lihat semua pesanan</TextLink>
    </EmptyState>
  ) : (
    <EmptyState text="Belum ada pesanan. Restu membuatkan drafnya begitu ada pelanggan yang memesan lewat chat." scene={BlankNote}>
      <ConsoleLink href="/demo" className="tombol">
        Coba pesan sebagai pelanggan
      </ConsoleLink>
    </EmptyState>
  );
