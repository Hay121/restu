import { expect, it } from "vitest";
import { workOn } from "@/agent/runtime/triggers";
import { listCatalog } from "@/domain/catalog/list";
import { FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say } = freshStore();
const find = async (name: string) => (await inStore(listCatalog)).find((product) => product.name.includes(name));

it("menghitung yang masih bisa dijual, dan menandai yang habis atau menipis", async () => {
  expect(await inStore(listCatalog)).toHaveLength(12);
  expect(await find("Gayo")).toMatchObject({ priceIdr: 90_000, available: 3, reserved: 0, level: "low", lowStockThreshold: 5 });
  expect(await find("Tumbler")).toMatchObject({ available: 0, level: "out" });
  expect(await find("Puntang")).toMatchObject({ available: 10, reserved: 2, level: "enough" });
  // Tepat di ambangnya belum menipis.
  expect(await find("Set seduh")).toMatchObject({ available: 5, level: "enough" });
});

it("barang yang dipesan mengurangi yang tersedia, dan bisa membuatnya menipis walau raknya masih penuh", async () => {
  const before = await find("Halimun");
  await workOn({ tenantId: storeId(), ...(await say(FIRST_SCENARIO.text)) });
  expect(await find("Halimun")).toMatchObject({ available: (before?.available ?? 0) - 2, reserved: (before?.reserved ?? 0) + 2 });
  await owner`update products set reserved = stock - 4 where tenant_id = ${storeId()} and name like '%Halimun%'`;
  expect(await find("Halimun")).toMatchObject({ available: 4, level: "low" });
});

it("menyebut batas kirimnya, dan tidak pernah membawa harga modal", async () => {
  expect(await find("Cold Brew")).toMatchObject({ limits: "Cold Brew 1 liter hanya bisa dikirim dengan layanan instan ke kode pos berawalan 16." });
  expect((await find("Gayo"))?.limits).toBeNull();
  expect(JSON.stringify(await inStore(listCatalog))).not.toContain("cost");
});

it("yang tidak dijual lagi tidak ikut, seperti yang dilihat agen", async () => {
  await owner`update products set is_active = false where tenant_id = ${storeId()} and name like '%Gayo%'`;
  expect(await find("Gayo")).toBeUndefined();
});
