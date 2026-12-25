import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listConversations } from "@/agent/runtime/conversations";
import { workOn } from "@/agent/runtime/triggers";
import { POST as block } from "@/app/api/customers/block/route";
import { POST as unblock } from "@/app/api/customers/unblock/route";
import { agentRuns, customers } from "@/db/schema";
import { readAuditQuery } from "@/domain/audit/filter";
import { listAudit } from "@/domain/audit/list";
import { listCustomers, readCustomer } from "@/domain/customers/list";
import { cancelOrder } from "@/domain/orders/cancel";
import { DISCOUNT_SCENARIO } from "@/domain/demo/scenarios";
import { createSandbox } from "@/domain/demo/sandbox";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore, readOrderByCode } from "./agent-helpers";
import { owner } from "./helpers";

// after() hanya ada di dalam server Next.js. Di sini yang diperiksa pekerjaan apa yang dijadwalkan.
const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const { storeId, inStore, say } = freshStore();
let dimas = "";
const idOf = async (name: string) => (await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name))))[0]?.id ?? "";
beforeEach(async () => {
  scheduled.mockReset();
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

describe("blokir dan buka blokir", () => {
  const site = "http://localhost:3000";
  async function press(route: typeof block, { customerId = dimas, origin = site, isSignedIn = true } = {}) {
    const session = await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) });
    const headers = { host: "localhost:3000", origin, "content-type": "application/json", ...(isSignedIn && { cookie: `${SESSION_COOKIE}=${session}` }) };
    return route(new NextRequest(`${site}/api/uji`, { method: "POST", headers, body: JSON.stringify({ customerId }) }));
  }
  const auditOf = async (aksi: string) => (await inStore((tx) => listAudit(tx, readAuditQuery({ aksi })))).entries;

  it("masuk audit atas nama pemilik, dan hanya sekali walau tombolnya ditekan dua kali", async () => {
    expect((await press(block)).status).toBe(200);
    expect((await press(block)).status).toBe(200);
    expect(await profile()).toMatchObject({ isBlocked: true });
    expect(await auditOf("customer.blocked")).toMatchObject([{ actor: "owner", label: "Pelanggan diblokir", entityType: "customer", entityId: dimas, customerName: "Dimas Aryo", summary: "Pemilik memblokir Dimas Aryo" }]);
    expect((await press(unblock)).status).toBe(200);
    expect(await profile()).toMatchObject({ isBlocked: false });
    expect(await auditOf("customer.unblocked")).toMatchObject([{ actor: "owner", label: "Blokir pelanggan dibuka", summary: "Pemilik membuka blokir Dimas Aryo" }]);
    expect((await inStore(listCustomers)).rows.filter(({ isBlocked }) => isBlocked)).toEqual([]);
  });

  it("selama diblokir pesannya tidak dikerjakan Restu, dan sesudah dibuka langsung dikerjakan", async () => {
    await press(block);
    const { conversationId } = await say(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    await workOn({ tenantId: storeId(), conversationId });
    const runs = () => inStore((tx) => tx.select({ status: agentRuns.status }).from(agentRuns));
    expect(await runs()).toEqual([]);
    expect(await inStore(listConversations)).toMatchObject([{ customerName: "Dimas Aryo", isBlocked: true, activity: "idle" }]);
    expect(scheduled).not.toHaveBeenCalled();

    await press(unblock);
    expect(scheduled).toHaveBeenCalledOnce();
    await scheduled.mock.calls[0]?.[0]();
    expect(await runs()).toEqual([{ status: "waiting_approval" }]);
  });

  it("membuka blokir tidak membangunkan percakapan pelanggan lain", async () => {
    await say("Halo", "Sari Wulandari");
    await press(block);
    await press(unblock);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("menolak yang tanpa sesi, dari situs lain, dan pelanggan toko lain", async () => {
    for (const route of [block, unblock]) {
      expect((await press(route, { isSignedIn: false })).status).toBe(401);
      expect((await press(route, { origin: "https://lain.example" })).status).toBe(403);
      expect((await press(route, { customerId: randomUUID() })).status).toBe(404);
    }
    expect((await press(block, { customerId: "bukan-uuid" })).status).toBe(400);
    expect(await profile()).toMatchObject({ isBlocked: false });
  });
});
