import type { ReactNode } from "react";
import type { StoreContents } from "@/domain/demo/store";
import { formatRupiah } from "@/lib/money";
import { ProductArt } from "@/ui/art/product-art";
import { Avatar } from "@/ui/avatar";
import { OrderStatusLabel } from "@/ui/order-status";

// Isi toko di bawah panggung, supaya perubahan stok dan pesanannya bisa dicocokkan.
export const StoreLists = ({ orders, products, customers }: StoreContents) => (
  <div className="@container mt-7 grid grid-cols-1 gap-12">
    <Products products={products} />
    <div className="grid grid-cols-1 items-start gap-12 @4xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] @4xl:gap-10">
      <Orders orders={orders} />
      <Customers customers={customers} />
    </div>
  </div>
);

// Di ponsel raknya satu papan panjang yang digeser, di layar lebar semua barangnya terlihat.
const Products = ({ products }: Pick<StoreContents, "products">) => (
  <section>
    <Title count={products.length}>Barang di rak</Title>
    <ul
      tabIndex={0}
      aria-label="Barang di rak"
      className="-mx-4 mt-1 grid auto-cols-[9.25rem] grid-flow-col overflow-x-auto px-4 pb-4 [scrollbar-width:thin] @2xl:mx-0 @2xl:auto-cols-auto @2xl:grid-flow-row @2xl:grid-cols-4 @2xl:gap-y-8 @2xl:overflow-visible @2xl:px-0 @4xl:grid-cols-6"
    >
      {products.map(({ sku, name, priceIdr, stock, reserved }) => (
        <li key={sku} className="isolate flex min-w-0 flex-col">
          <ProductArt name={name} className={`mx-auto -mb-3 h-24 ${stock === 0 ? "opacity-35 grayscale" : ""}`} />
          <span aria-hidden className="papan-rak -z-10 block shrink-0" />
          <div className="relative mx-1.5 -mt-2 grow bg-kertas px-3 pt-2 pb-2.5 shadow-kertas">
            <p className="text-sm leading-snug font-semibold wrap-anywhere">{name}</p>
            <p className="mt-0.5 text-lg font-extrabold tracking-[-0.03em]">{formatRupiah(priceIdr)}</p>
            <p className="text-sm text-tinta-2">
              {stock === 0 ? "Stok habis" : `Tersedia ${stock - reserved}`}
              {reserved > 0 && `, dipesan ${reserved}`}
            </p>
          </div>
        </li>
      ))}
    </ul>
  </section>
);

const Orders = ({ orders }: Pick<StoreContents, "orders">) => (
  <section className="@container">
    <Title count={orders.length}>Semua pesanan</Title>
    <ul className="mt-3 grid grid-cols-1 gap-x-8 bg-kertas px-5 py-1.5 shadow-kertas @3xl:grid-cols-2 @max-sm:px-3.5 @max-3xs:px-3">
      {orders.map(({ code, status, totalIdr, customerName, age }) => (
        <Person
          key={code}
          name={customerName}
          detail={
            <>
              {code}
              <span className="@max-sm:hidden">, {age}</span>
            </>
          }
          amountIdr={totalIdr}
          trail={<OrderStatusLabel status={status} />}
        />
      ))}
    </ul>
  </section>
);

const Customers = ({ customers }: Pick<StoreContents, "customers">) => (
  <section>
    <Title count={customers.length}>Pelanggan</Title>
    <ul className="mt-3 grid grid-cols-1 bg-kertas px-5 py-1.5 shadow-kertas @max-sm:px-3.5 @max-3xs:px-3">
      {customers.map(({ id, name, orderCount, totalSpentIdr }) => (
        <Person key={id} name={name} detail={orderCount === 0 ? "Belum ada pesanan yang jadi" : `${orderCount} pesanan`} amountIdr={totalSpentIdr} />
      ))}
    </ul>
  </section>
);

const Title = ({ count, children }: { count: number; children: ReactNode }) => (
  <h2 className="text-xl font-extrabold">
    {children} <span className="ml-1 font-semibold">{count}</span>
  </h2>
);

// Bila hurufnya dibesarkan sampai tidak muat, sisi kanan baris turun ke bawah namanya.
type PersonProps = { name: string; detail: ReactNode; amountIdr: number; trail?: ReactNode };
const Person = ({ name, detail, amountIdr, trail }: PersonProps) => (
  <li className="flex flex-wrap items-center gap-x-2.5 border-b-[1.5px] border-garis py-2.5 last:border-b-0">
    <Avatar name={name} />
    <div className="min-w-0 flex-1 basis-24">
      <p className="leading-snug font-bold wrap-anywhere">{name}</p>
      <p className="text-sm text-tinta-2">{detail}</p>
    </div>
    <div className="ml-auto text-right">
      {amountIdr > 0 && <p className="font-bold tabular-nums">{formatRupiah(amountIdr)}</p>}
      {trail}
    </div>
  </li>
);
