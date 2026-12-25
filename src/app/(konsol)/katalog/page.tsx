import type { Metadata } from "next";
import { listCatalog } from "@/domain/catalog/list";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { CatalogList } from "@/ui/console/catalog-list";
import { TextLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { StockUpload } from "@/ui/console/stock-upload";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Katalog" };

const [, , { text: IMPORT_COMMAND }] = MISSION_TEMPLATES;

// Katalog dan stok (PRD §7.5 S9). Barang dan harganya hanya dibaca; stoknya diperbarui dari berkas CSV lewat misi.
export default async function CatalogPage() {
  const opened = await readPage(listCatalog);
  if (!opened) return <NoStore />;
  const { store, content: products } = opened;
  return (
    <Page title="Katalog" note={<p className="mt-1 max-w-xl text-tinta-2">Restu menjual dengan harga ini, dan hanya menawarkan yang tersedia. Barang di pesanan yang belum dibayar dihitung sebagai dipesan.</p>}>
      {products.length > 0 ? (
        <div className="max-w-3xl">
          <TextLink href="#perbarui-stok">Perbarui stok dari berkas</TextLink>
          <CatalogList products={products} />
          <StockUpload storeSlug={store.slug} command={IMPORT_COMMAND} />
        </div>
      ) : (
        <EmptyState text="Belum ada barang yang dijual, jadi Restu belum bisa menerima pesanan." />
      )}
    </Page>
  );
}
