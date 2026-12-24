import type { Metadata } from "next";
import { listCatalog } from "@/domain/catalog/list";
import { CatalogList } from "@/ui/console/catalog-list";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Katalog" };

// Katalog dan stok (PRD §7.5 S9), hanya untuk dibaca.
export default async function CatalogPage() {
  const opened = await readPage(listCatalog);
  if (!opened) return <NoStore />;
  const { content: products } = opened;
  return (
    <Page title="Katalog" note={<p className="mt-1 max-w-xl text-tinta-2">Restu menjual dengan harga ini, dan hanya menawarkan yang tersedia. Barang di pesanan yang belum dibayar dihitung sebagai dipesan.</p>}>
      {products.length > 0 ? (
        <div className="max-w-3xl">
          <CatalogList products={products} />
        </div>
      ) : (
        <EmptyState text="Belum ada barang yang dijual, jadi Restu belum bisa menerima pesanan." />
      )}
    </Page>
  );
}
