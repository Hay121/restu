import { desc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { POST } from "@/app/api/demo/simulate/route";
import { POST as playStep } from "@/app/api/demo/step/route";
import { agentRuns, customers, messages, orders, payments, shipments } from "@/db/schema";
import { findSimulatedBill } from "@/domain/payments/simulate";
import { env } from "@/lib/env";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";

// Tombol "Bayar sekarang" di halaman tagihan simulasi. Siapa yang boleh menekannya diuji di rute-pesan.test.ts.
const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const site = "http://localhost:3000";
const { inStore, storeId } = freshStore();
let ref = "";
beforeEach(async () => {
  scheduled.mockClear();
  const [bill] = await inStore((tx) => tx.select({ ref: payments.providerRef }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1012")));
  ref = bill?.ref ?? "";
});

const headersFor = async (type: string) => {
  const session = await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) });
  return { cookie: `${SESSION_COOKIE}=${session}`, host: "localhost:3000", origin: site, "content-type": type };
};
const press = async () =>
  POST(new NextRequest(`${site}/api/demo/simulate`, { method: "POST", headers: await headersFor("application/x-www-form-urlencoded"), body: new URLSearchParams({ ref }) }));
const statusOf = async () => (await inStore((tx) => tx.select({ status: orders.status }).from(orders).where(eq(orders.code, "KTH-1012"))))[0]?.status;

it("melunasi pesanannya, menyuruh agen bekerja, lalu kembali ke halaman tagihannya", async () => {
  const answer = await press();
  expect(answer.status).toBe(303);
  expect(answer.headers.get("location")).toBe(`/bayar/${ref}`);
  expect(await statusOf()).toBe("paid");
  expect(scheduled).toHaveBeenCalledTimes(1);

  await scheduled.mock.calls[0]?.[0]();
  expect(await inStore((tx) => tx.select().from(agentRuns))).toMatchObject([{ triggerType: "payment_event", status: "completed" }]);
  expect(await statusOf()).toBe("processing");
});

it("yang ditekan dua kali tidak memulai pekerjaan kedua", async () => {
  await press();
  await press();
  expect(scheduled).toHaveBeenCalledTimes(1);
  expect(await inStore((tx) => tx.$count(agentRuns))).toBe(1);
});

describe("nota di halaman bayar", () => {
  const read = () => inStore((tx) => findSimulatedBill(tx, ref));

  it("menyebut barang, potongan, dan ongkir yang jumlahnya sama dengan tagihannya", async () => {
    const bill = await read();
    expect(bill).toMatchObject({ status: "pending", orderCode: "KTH-1012", storeName: "Kopi Tepi Hujan" });
    const { goods = [], discountIdr = 0, shippingCostIdr = 0, amountIdr } = bill ?? {};
    expect(goods.length).toBeGreaterThan(0);
    expect(goods.reduce((sum, { totalIdr }) => sum + totalIdr, 0) - discountIdr + shippingCostIdr).toBe(amountIdr);
  });

  it("tidak menyebut isi pesanan yang berubah sesudah tagihannya dibuat", async () => {
    const before = await read();
    await inStore((tx) => tx.update(orders).set({ shippingCostIdr: sql`${orders.shippingCostIdr} + 5000`, totalIdr: sql`${orders.totalIdr} + 5000` }).where(eq(orders.code, "KTH-1012")));
    expect(await read()).toMatchObject({ amountIdr: before?.amountIdr, goods: [], discountIdr: 0, shippingCostIdr: 0, delivery: null });
  });

  it("tagihan yang tidak dikenal tidak punya nota", async () => {
    expect(await inStore((tx) => findSimulatedBill(tx, "tidak-ada"))).toBeNull();
  });
});

describe("tombol Alat demo di panggung", () => {
  const RATNA = "Bu Ratna";
  const play = async (step: string, orderCode = "KTH-1012") => {
    const [customer] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, RATNA)));
    const body = JSON.stringify({ customerId: customer?.id, orderCode, step });
    const answer = await playStep(new NextRequest(`${site}/api/demo/step`, { method: "POST", headers: await headersFor("application/json"), body }));
    const agentWork = scheduled.mock.calls.at(-1)?.[0];
    scheduled.mockClear();
    await agentWork?.();
    return answer;
  };
  const card = async (answer: Response) => (await answer.json()).orders.find(({ code }: { code: string }) => code === "KTH-1012");
  const lastText = async () => (await inStore((tx) => tx.select().from(messages).orderBy(desc(messages.createdAt)).limit(1)))[0];

  it("memainkan seluruh perjalanan pesanan: dibayar, dibawa kurir, sampai", async () => {
    expect(await card(await play("pay"))).toMatchObject({ status: "paid", payUrl: null, demoSteps: [] });
    const [shipment] = await inStore((tx) => tx.select().from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).where(eq(orders.code, "KTH-1012")));
    expect(shipment?.shipments).toMatchObject({ status: "booked", provider: "mock" });
    expect((await lastText())?.body).toContain(`Nomor resi: ${shipment?.shipments.waybill}`);

    expect(await card(await play("in_transit"))).toMatchObject({ status: "shipped", shipment: { isSimulated: true }, demoSteps: ["delivered", "cancelled"] });
    expect(await lastText()).toMatchObject({ sender: "system", body: expect.stringContaining("Paket KTH-1012 sudah dibawa kurir, Kak.") });
    expect(await card(await play("delivered"))).toMatchObject({ status: "delivered", demoSteps: [] });
    expect((await lastText())?.body).toContain("Paket KTH-1012 sudah sampai, Kak.");
    expect(await inStore((tx) => tx.$count(agentRuns))).toBe(1); // Perjalanan paketnya tidak memanggil AI.
  });

  it("kurir yang batal: agen mencarikan gantinya dan mengabari pelanggan", async () => {
    await play("pay");
    expect(await card(await play("cancelled"))).toMatchObject({ status: "paid", shipment: null });
    const parcels = await inStore((tx) => tx.select({ status: shipments.status, waybill: shipments.waybill }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).where(eq(orders.code, "KTH-1012")).orderBy(shipments.createdAt));
    expect(parcels.map(({ status }) => status)).toEqual(["cancelled", "booked"]);
    expect(parcels[1]?.waybill).not.toBe(parcels[0]?.waybill);
    const told = (await lastText())?.body;
    expect(told).toContain("batal mengantar");
    expect(told).toContain(`Nomor resi: ${parcels[1]?.waybill}`);
  });

  it("kurir batal memotong jatah pesan, karena agennya bekerja lagi; langkah lain tidak", async () => {
    const config = env();
    const perDay = config.SIM_MESSAGES_PER_DAY;
    onTestFinished(() => void (config.SIM_MESSAGES_PER_DAY = perDay));
    config.SIM_MESSAGES_PER_DAY = 1;
    await play("pay");
    expect((await play("cancelled")).status).toBe(200);
    const refused = await play("cancelled");
    expect(refused.status).toBe(429);
    expect((await refused.json()).error).toContain("batas 1 pesan dan misi sehari");
    expect((await play("in_transit")).status).toBe(200);
  });

  it("yang tidak mungkin terjadi ditolak dengan sebabnya", async () => {
    expect((await play("delivered")).status).toBe(409);
    expect((await play("pay", "KTH-1004")).status).toBe(409); // Sudah lama lunas.
    expect((await play("terbang")).status).toBe(400);
  });
});
