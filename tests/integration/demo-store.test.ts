import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { createSandbox } from "@/domain/demo/sandbox";
import { openDemoStore, readStoreContents } from "@/domain/demo/store";
import { cleanUp } from "./helpers";

const created: { id: string }[] = [];
afterAll(() => cleanUp(...created));

async function openNewStore() {
  const { tenantId, slug } = await createSandbox();
  created.push({ id: tenantId });
  return { tenantId, slug, contents: await withTenant(tenantId, readStoreContents) };
}

it("isi toko demo lengkap, pesanan terbaru di atas", async () => {
  const { contents } = await openNewStore();
  expect(contents.products).toHaveLength(12);
  expect(contents.customers).toHaveLength(8);
  expect(contents.orders).toHaveLength(15);
  expect(contents.orders[0]).toMatchObject({ code: "KTH-1015", customerName: "Mbak Intan", status: "paid" });
});

it("tidak membawa harga modal, nomor telepon, atau alamat pelanggan", async () => {
  const { contents } = await openNewStore();
  expect(JSON.stringify(contents)).not.toMatch(/costIdr|0812-0000|Jl\. Contoh/);
});

it("dibuka pada pemeran teks cepat pertama, lalu pada pelanggan yang terakhir menulis", async () => {
  const { tenantId, slug, contents } = await openNewStore();
  const idOf = (name: string) => contents.customers.find((customer) => customer.name === name)?.id ?? "";
  const open = () => withTenant(tenantId, openDemoStore);
  expect(await open()).toMatchObject({ slug, name: "Kopi Tepi Hujan", isShared: false, customerId: idOf("Sari Wulandari") });

  await withTenant(tenantId, (tx) => receiveCustomerMessage(tx, { tenantId, customerId: idOf("Yoga Pratama"), text: "Halo" }));
  expect(await open()).toMatchObject({ customerId: idOf("Yoga Pratama") });
});

it("null bila tokonya sudah tidak ada", async () => {
  expect(await withTenant(randomUUID(), openDemoStore)).toBeNull();
});
