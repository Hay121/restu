import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db/tenant";
import { searchProducts } from "@/domain/catalog/search";
import { createSandbox } from "@/domain/demo/sandbox";
import { cleanUp } from "./helpers";

let tenantId: string;

beforeAll(async () => {
  ({ tenantId } = await createSandbox());
});
afterAll(() => cleanUp({ id: tenantId }));

const search = (query: string) => withTenant(tenantId, (tx) => searchProducts(tx, query));
const skusOf = async (query: string) => (await search(query)).map((product) => product.sku);

describe("mencari produk", () => {
  it.each([
    ["Halimun 200g", "KTH-HLM-200"],
    ["keripik talas", "KTH-KTL-150"],
    ["COLD BREW", "KTH-CBR-1L"],
    ["drip bag buat kado", "KTH-DRP-10"],
    ["KTH-GYO-200", "KTH-GYO-200"],
  ])("%s: yang paling cocok ada di urutan pertama", async (query, sku) => {
    expect((await skusOf(query))[0]).toBe(sku);
  });

  it("mengembalikan paling banyak lima produk", async () => {
    expect(await search("kopi")).toHaveLength(5);
  });

  it("menghitung stok yang masih tersedia, bukan stok di rak", async () => {
    const [halimun] = await search("halimun");
    expect(halimun).toMatchObject({ priceIdr: 85_000, available: 23 }); // 24 di rak, 1 direservasi pesanan Fajar.
  });

  it.each(["", "   ", "%", "x' or '1'='1"])("tidak menganggap %j sebagai semua produk", async (query) => {
    expect((await skusOf(query)).length).toBeLessThan(3);
  });

  it("tidak pernah membawa harga modal", async () => {
    expect(JSON.stringify(await search("kopi"))).not.toMatch(/cost/i);
  });
});
