import { z } from "zod";
import { MAX_RESULTS, searchProducts as search } from "../../domain/catalog/search.ts";
import { describeConstraints } from "../../domain/shipping/constraints.ts";
import { reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

export const searchProducts = defineTool({
  name: "search_products",
  label: "Cari produk",
  description:
    "Mencari produk menurut kata di nama atau SKU-nya. Hasilnya SKU, harga, stok yang tersedia, dan batas pengiriman. " +
    "Pakai sebelum menyebut harga atau stok. Untuk beberapa produk, panggil sekali per produk di giliran yang sama. " +
    "Barang yang sudah ada di pesanan aktif pelanggan ini tidak lagi dihitung sebagai tersedia.",
  input: z.object({ reason, query: z.string().min(1).max(100).describe("Nama produk, misalnya: halimun 200 g.") }),
  risk: "read",
  scopes: ["customer", "mission"],
  source: "basis data",
  async run(tx, { input }) {
    const products = await search(tx, input.query);
    return {
      products: products.map((product) => ({
        sku: product.sku,
        name: product.name,
        price_idr: product.priceIdr,
        available: product.available,
        ...(Object.keys(product.constraints).length > 0 && { delivery: describeConstraints(product) }),
      })),
      ...(products.length === 0 && { note: "Tidak ada yang cocok. Coba satu kata saja dari nama produknya." }),
      ...(products.length === MAX_RESULTS && { note: "Ini lima teratas. Mungkin masih ada yang lain; persempit kata pencariannya." }),
    };
  },
  describe: ({ query }, output) =>
    `Mencari "${query}"${output ? `: ${output.products.map(({ name }) => name).join(", ") || "tidak ketemu"}` : ""}`,
});
