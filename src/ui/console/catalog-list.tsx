import { PackageX, TriangleAlert, Truck } from "lucide-react";
import type { CatalogItem } from "@/domain/catalog/list";
import { formatRupiah } from "@/lib/money";
import { Meter } from "@/ui/meter";
import { Amount } from "@/ui/paper/amount";
import { GoodsRow } from "./goods";

const count = new Intl.NumberFormat("id-ID");

const MOST_SHOWN = 3; // Yang digambar di raknya, satu tiap kelipatan batas menipisnya. Angkanya selalu ditulis di labelnya.
const FULL = 4; // Garis stoknya penuh bila yang tersedia sekian kali batas menipisnya.

// Yang perlu diisi ulang lebih dulu, dari yang paling sedikit: itu yang bisa dikerjakan pemilik hari ini.
export function CatalogList({ products }: { products: CatalogItem[] }) {
  const short = products.filter(({ level }) => level !== "enough").sort((a, b) => a.available - b.available);
  return (
    <>
      <Shelf title="Perlu diisi ulang" products={short} />
      <Shelf isWide title="Stok cukup" products={products.filter(({ level }) => level === "enough")} />
    </>
  );
}

// Papannya menerus sampai tepi, juga di baris yang barangnya tidak penuh: tiap papan dipanjangkan, lalu dipotong daftarnya.
const Shelf = ({ title, products, isWide = false }: { title: string; products: CatalogItem[]; isWide?: boolean }) =>
  products.length > 0 && (
    <section className={`min-w-0 ${isWide ? "@4xl:col-span-full" : ""}`}>
      <h2 className="text-xl font-extrabold">{title}</h2>
      <ul className={`mt-1 grid grid-cols-2 gap-y-7 overflow-x-clip pb-2 @max-3xs:grid-cols-1 @2xl:grid-cols-3 ${isWide ? "@4xl:grid-cols-5" : "@4xl:grid-cols-2"}`}>
        {products.map((product) => (
          <li key={product.sku} className="flex min-w-0 flex-col">
            <span className="flex h-24 items-end justify-center @xl:h-29">
              <GoodsRow
                goods={[{ name: product.name, qty: Math.ceil(product.available / product.lowStockThreshold) }]}
                most={MOST_SHOWN}
                className={`text-[6rem] [--tampak:0.4em] @xl:text-[7rem] ${product.level === "out" ? "opacity-35 grayscale" : ""}`}
              />
            </span>
            <span aria-hidden className="papan-rak -mr-[100vw] block" />
            <PriceTag {...product} />
          </li>
        ))}
      </ul>
    </section>
  );

// Label harga yang terjepit di tepi papannya.
const PriceTag = ({ name, priceIdr, available, reserved, lowStockThreshold, level, limits }: CatalogItem) => (
  <div className="relative mx-1.5 -mt-2.5 flex flex-col bg-kertas shadow-kertas">
    <div className="@container px-3 pt-2.5 pb-3">
      <h3 className="leading-snug font-bold tracking-normal wrap-anywhere">{name}</h3>
      <p className="mt-1.5">
        <Amount text={formatRupiah(priceIdr)} share={1} max={1.75} />
      </p>
      <div className="mt-2 mb-1.5">
        <Meter part={available / (lowStockThreshold * FULL)} />
      </div>
      <p className="flex flex-wrap gap-x-3 text-sm tabular-nums">
        <span className="font-bold">{count.format(available)} tersedia</span>
        {reserved > 0 && <span className="text-tinta-2">{count.format(reserved)} dipesan</span>}
      </p>
      {limits && (
        <p className="mt-2 flex items-start gap-1.5 border-t-[1.5px] border-garis pt-2 text-sm">
          <Truck size={17} strokeWidth={2} className="mt-px shrink-0" aria-hidden /> {withoutName(limits, name)}
        </p>
      )}
    </div>
    {level !== "enough" && (
      <p className="order-first flex items-start gap-1.5 bg-tinta px-3 py-2 text-sm font-bold text-kertas">
        {level === "out" ? <PackageX size={17} strokeWidth={2} className="mt-px shrink-0" aria-hidden /> : <TriangleAlert size={17} strokeWidth={2} className="mt-px shrink-0" aria-hidden />}
        {level === "out" ? "Habis" : `Stok menipis, kurang dari ${lowStockThreshold}`}
      </p>
    )}
  </div>
);

// Nama barangnya sudah tertulis di labelnya, jadi kalimat batas kirimnya tidak perlu mengulanginya.
function withoutName(limits: string, name: string): string {
  if (!limits.startsWith(`${name} `)) return limits;
  const rest = limits.slice(name.length + 1);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
