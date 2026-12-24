import type { Metadata } from "next";
import { cookies } from "next/headers";
import { readDemoStore, type DemoStore } from "@/domain/demo/store";
import { formatRupiah } from "@/lib/money";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { formatAge, formatWib } from "@/lib/time";
import { Logo } from "@/ui/logo";
import { MessagePage } from "@/ui/message-page";
import { OrderStatusLabel } from "@/ui/order-status";
import { StartDemoButton } from "@/ui/start-demo-button";

export const metadata: Metadata = { title: "Toko demo" };

export default async function DemoPage() {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const demo = session && (await readDemoStore(session.tenantId));
  if (!demo) {
    return (
      <MessagePage
        title="Belum ada toko demo di peramban ini"
        text="Toko demo terhapus otomatis setelah masa berlakunya habis. Kamu bisa membuat yang baru sekarang."
      >
        <StartDemoButton />
      </MessagePage>
    );
  }

  const { store, orders, products, customers } = demo;
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-4 pb-16">
      <Logo />
      <h1 className="mt-6 text-2xl font-bold">{store.name}</h1>
      <p className="mt-2 text-tinta-2">
        Toko contoh milikmu sendiri, <span className="font-semibold text-tinta">{store.slug}</span>
        {store.expiresAt && <>. Berlaku sampai {formatWib(store.expiresAt)}</>}.
      </p>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-2">
        <Orders orders={orders} />
        <div className="grid gap-8">
          <Products products={products} />
          <Customers customers={customers} />
        </div>
      </div>
    </main>
  );
}

function Panel({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-bold">
        {title} <span className="font-normal text-tinta-2">{count}</span>
      </h2>
      <ul className="mt-3 divide-y divide-garis rounded-m border border-garis bg-permukaan">{children}</ul>
    </section>
  );
}

const row = "flex items-start justify-between gap-3 px-3 py-3 sm:px-4";

function Orders({ orders }: Pick<DemoStore, "orders">) {
  const now = new Date();
  return (
    <Panel title="Pesanan" count={orders.length}>
      {orders.map((order) => (
        <li key={order.code} className={row}>
          <div>
            <p className="font-semibold">{order.customerName}</p>
            <p className="text-sm text-tinta-2">
              {order.code}, {formatAge(order.createdAt, now)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold tabular-nums">{formatRupiah(order.totalIdr)}</p>
            <OrderStatusLabel status={order.status} />
          </div>
        </li>
      ))}
    </Panel>
  );
}

function Products({ products }: Pick<DemoStore, "products">) {
  return (
    <Panel title="Katalog" count={products.length}>
      {products.map(({ sku, name, priceIdr, stock, reserved }) => (
        <li key={sku} className={row}>
          <div>
            <p className="font-semibold">{name}</p>
            <p className="text-sm text-tinta-2">
              {stock === 0 ? "Stok habis" : `Tersedia ${stock - reserved}`}
              {reserved > 0 && `, dipesan ${reserved}`}
            </p>
          </div>
          <p className="font-semibold tabular-nums">{formatRupiah(priceIdr)}</p>
        </li>
      ))}
    </Panel>
  );
}

function Customers({ customers }: Pick<DemoStore, "customers">) {
  return (
    <Panel title="Pelanggan" count={customers.length}>
      {customers.map(({ id, name, orderCount, totalSpentIdr }) => (
        <li key={id} className={row}>
          <div>
            <p className="font-semibold">{name}</p>
            <p className="text-sm text-tinta-2">{orderCount === 0 ? "Belum pernah memesan" : `${orderCount} pesanan`}</p>
          </div>
          <p className="tabular-nums">{formatRupiah(totalSpentIdr)}</p>
        </li>
      ))}
    </Panel>
  );
}
