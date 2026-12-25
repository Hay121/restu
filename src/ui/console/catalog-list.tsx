import { PackageX, TriangleAlert } from "lucide-react";
import type { CatalogItem } from "@/domain/catalog/list";
import { formatRupiah } from "@/lib/money";

// Yang perlu diisi ulang lebih dulu, dari yang paling sedikit: itu yang bisa dikerjakan pemilik hari ini.
export function CatalogList({ products }: { products: CatalogItem[] }) {
  const short = products.filter(({ level }) => level !== "enough").sort((a, b) => a.available - b.available);
  return (
    <>
      <Shelf title="Perlu diisi ulang" products={short} />
      <Shelf title="Stok cukup" products={products.filter(({ level }) => level === "enough")} />
    </>
  );
}

const Shelf = ({ title, products }: { title: string; products: CatalogItem[] }) =>
  products.length > 0 && (
    <section className="mt-6">
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="mt-2 divide-y divide-garis rounded-m border border-garis bg-permukaan">
        {products.map((product) => (
          <li key={product.sku} className="flex flex-wrap items-baseline gap-x-4 px-4 py-3 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_6rem_6rem_5rem]">
            <span className="min-w-0 flex-1 basis-40 font-semibold text-pretty">{product.name}</span>
            <span className="text-right tabular-nums">{formatRupiah(product.priceIdr)}</span>
            <Stock {...product} />
            {product.level === "low" && (
              <span className="col-span-full flex basis-full items-center gap-1 text-sm font-semibold">
                <TriangleAlert size={16} strokeWidth={1.75} className="shrink-0" aria-hidden /> Stok menipis, kurang dari {product.lowStockThreshold}
              </span>
            )}
            {product.limits && <span className="col-span-full basis-full text-sm text-tinta-2">{product.limits}</span>}
          </li>
        ))}
      </ul>
    </section>
  );

// Di layar sempit keduanya sebaris di bawah nama. Di layar lebar masing-masing punya kolom, supaya angkanya sejajar.
const Stock = ({ available, reserved, level }: CatalogItem) => (
  <span className="flex basis-full flex-wrap gap-x-3 text-sm tabular-nums @2xl:contents">
    {level === "out" ? (
      <span className="inline-flex items-center gap-1 font-semibold @2xl:justify-self-end">
        <PackageX size={16} strokeWidth={1.75} aria-hidden /> Habis
      </span>
    ) : (
      <span className="@2xl:text-right">{available} tersedia</span>
    )}
    {reserved > 0 && <span className="text-tinta-2 @2xl:text-right">{reserved} dipesan</span>}
  </span>
);
