import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { customers } from "@/db/schema";
import { listCustomers, readCustomer } from "@/domain/customers/list";
import { cancelOrder } from "@/domain/orders/cancel";
import { createSandbox } from "@/domain/demo/sandbox";
import { freshStore, readOrderByCode } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say } = freshStore();
let dimas = "";
const idOf = async (name: string) => (await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name))))[0]?.id ?? "";
beforeEach(async () => {
  dimas = await idOf("Dimas Aryo");
});
const profile = (id = dimas) => inStore((tx) => readCustomer(tx, id));

describe("daftar pelanggan", () => {
  it("yang belanjanya paling banyak di atas, dengan pesanan terakhirnya", async () => {
    const { total, rows } = await inStore(listCustomers);
    expect(total).toBe(8);
    expect(rows.map(({ name, orderCount, totalSpentIdr }) => [name, orderCount, totalSpentIdr])).toEqual([
      ["Dimas Aryo", 4, 918_500],
      ["Mbak Intan", 6, 868_000],
      ["Bu Ratna", 2, 259_000],
      ["Sari Wulandari", 1, 152_000],
      ["Fajar Nugroho", 1, 0],
      ["Lia Kusuma", 1, 0],
      ["Pembeli Iseng", 0, 0],
      ["Yoga Pratama", 0, 0],
    ]);
    const hoursAgo = (name: string) => Math.round((Date.now() - (rows.find((row) => row.name === name)?.lastOrderAt?.getTime() ?? 0)) / 3_600_000);
    expect(hoursAgo("Dimas Aryo")).toBe(60);
    expect(rows.find(({ name }) => name === "Yoga Pratama")).toMatchObject({ lastOrderAt: null, isBlocked: false });
  });

  it("pesanan yang batal tidak dihitung sebagai pesanan terakhir", async () => {
    await inStore(async (tx) => cancelOrder(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, "KTH-1014")).id, actor: "system", why: "tidak jadi" }));
    expect((await inStore(listCustomers)).rows.find(({ name }) => name === "Fajar Nugroho")).toMatchObject({ orderCount: 0, lastOrderAt: null });
  });
});

describe("profil pelanggan", () => {
  it("memuat kontak, belanja, semua pesanannya, dan percakapannya", async () => {
    expect(await profile()).toMatchObject({
      name: "Dimas Aryo",
      phone: "0812-0000-0102",
      address: { city: "Dramaga, Bogor", postalCode: "16680" },
      isBlocked: false,
      orderCount: 4,
      totalSpentIdr: 918_500,
      conversationId: null,
      orders: [{ code: "KTH-1010" }, { code: "KTH-1008", totalIdr: 239_500 }, { code: "KTH-1005" }, { code: "KTH-1002" }],
    });
    const { conversationId } = await say("Halo", "Dimas Aryo");
    expect(await profile()).toMatchObject({ conversationId });
  });

  it("yang tidak ada di toko ini tidak ditemukan", async () => {
    expect(await profile(randomUUID())).toBeNull();
    const other = await createSandbox();
    const [stranger] = await owner`select id from customers where tenant_id = ${other.tenantId} limit 1`;
    expect(await profile(stranger?.id)).toBeNull();
    await owner`delete from tenants where id = ${other.tenantId}`;
  });
});
