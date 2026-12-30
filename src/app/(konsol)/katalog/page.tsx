import type { Metadata } from "next";
import { listCatalog } from "@/domain/catalog/list";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { BlankNote } from "@/ui/art/scenes";
import { CatalogList } from "@/ui/console/catalog-list";
import { EmptyState, Page } from "@/ui/console/page";
import { StockUpload } from "@/ui/console/stock-upload";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Katalog" };

const SAMPLED = 3;
const [, , { text: IMPORT_COMMAND }] = MISSION_TEMPLATES;

// Katalog dan stok (PRD §7.5 S9). Barang dan harganya hanya dibaca; stoknya diperbarui dari berkas CSV lewat misi.
export default async function CatalogPage() {
  const opened = await readPage(listCatalog);
  if (!opened) return <NoStore />;
  const { store, content: products } = opened;
  if (products.length === 0) {
    return (
      <Page title="Katalog" back={{ href: "/pesanan", label: "Pesanan" }}>
        <EmptyState text="Belum ada barang yang dijual, jadi Restu belum bisa menerima pesanan." scene={BlankNote} />
      </Page>
    );
  }
  // Yang paling sedikit lebih dulu: itu yang akan ditulis pemilik di berkasnya.
  const sample = products.toSorted((a, b) => a.available - b.available).slice(0, SAMPLED).map(({ sku, available, reserved }) => ({ sku, stock: available + reserved }));
  const isShort = products.some(({ level }) => level !== "enough");
  return (
    <Page
      title="Katalog"
      back={{ href: "/pesanan", label: "Pesanan" }}
      note={<p>Restu menjual dengan harga ini, dan hanya menawarkan yang tersedia. Barang di pesanan yang belum dibayar dihitung sebagai dipesan.</p>}
      action={
        <a href="#perbarui-stok" className="tombol tombol-polos tombol-kecil @4xl:hidden">
          Perbarui stok
        </a>
      }
    >
      <div className="mt-6 grid grid-cols-1 gap-x-10 gap-y-9 @4xl:grid-cols-2">
        <CatalogList products={products} />
        {/* Di laptop di sebelah rak yang perlu diisi ulang, atau selebar halamannya bila rak itu tidak ada. */}
        <StockUpload storeSlug={store.slug} command={IMPORT_COMMAND} sample={sample} className={isShort ? "@4xl:col-start-2 @4xl:row-start-1 @4xl:self-start" : "@4xl:col-span-full"} />
      </div>
    </Page>
  );
}
