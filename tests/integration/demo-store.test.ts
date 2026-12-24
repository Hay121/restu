import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { createSandbox } from "@/domain/demo/sandbox";
import { readDemoStore } from "@/domain/demo/store";
import { cleanUp } from "./helpers";

const created: { id: string }[] = [];
afterAll(() => cleanUp(...created));

async function openNewStore() {
  const { tenantId, slug } = await createSandbox();
  created.push({ id: tenantId });
  return { slug, demo: await readDemoStore(tenantId) };
}

it("isi halaman toko demo lengkap, pesanan terbaru di atas", async () => {
  const { slug, demo } = await openNewStore();
  expect(demo?.store.slug).toBe(slug);
  expect(demo?.products).toHaveLength(12);
  expect(demo?.customers).toHaveLength(8);
  expect(demo?.orders).toHaveLength(15);
  expect(demo?.orders[0]).toMatchObject({ code: "KTH-1015", customerName: "Mbak Intan", status: "paid" });
});

it("tidak membawa harga modal, nomor telepon, atau alamat pelanggan", async () => {
  const { demo } = await openNewStore();
  expect(JSON.stringify(demo)).not.toMatch(/costIdr|0812-0000|Jl\. Contoh/);
});

it("null bila tokonya sudah tidak ada", async () => {
  expect(await readDemoStore(randomUUID())).toBeNull();
});
