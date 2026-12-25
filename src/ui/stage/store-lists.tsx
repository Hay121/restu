import type { StoreContents } from "@/domain/demo/store";
import { formatRupiah } from "@/lib/money";
import { OrderStatusLabel } from "@/ui/order-status";

// Isi toko di bawah panggung, supaya perubahan stok dan pesanannya bisa dicocokkan.
export function StoreLists({ orders, products, customers }: StoreContents) {
  return (
    <div className="mt-12 grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
      <Orders orders={orders} />
      <div className="grid grid-cols-1 gap-8">
        <Products products={products} />
        <Customers customers={customers} />
      </div>
    </div>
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

// Bila hurufnya dibesarkan sampai tidak muat, sisi kanan baris turun ke bawah namanya.
const row = "flex flex-wrap items-start justify-between gap-x-3 px-3 py-3 sm:px-4";
const rowName = "min-w-0 flex-1 basis-24";

function Orders({ orders }: Pick<StoreContents, "orders">) {
  return (
    <Panel title="Pesanan" count={orders.length}>
      {orders.map((order) => (
        <li key={order.code} className={row}>
          <div className={rowName}>
            <p className="font-semibold">{order.customerName}</p>
            <p className="text-sm text-tinta-2">
              {order.code}, {order.age}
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

function Products({ products }: Pick<StoreContents, "products">) {
  return (
    <Panel title="Katalog" count={products.length}>
      {products.map(({ sku, name, priceIdr, stock, reserved }) => (
        <li key={sku} className={row}>
          <div className={rowName}>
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

function Customers({ customers }: Pick<StoreContents, "customers">) {
  return (
    <Panel title="Pelanggan" count={customers.length}>
      {customers.map(({ id, name, orderCount, totalSpentIdr }) => (
        <li key={id} className={row}>
          <div className={rowName}>
            <p className="font-semibold">{name}</p>
            <p className="text-sm text-tinta-2">{orderCount === 0 ? "Belum ada pesanan yang jadi" : `${orderCount} pesanan`}</p>
          </div>
          <p className="tabular-nums">{formatRupiah(totalSpentIdr)}</p>
        </li>
      ))}
    </Panel>
  );
}
