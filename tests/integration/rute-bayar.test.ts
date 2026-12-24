import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/demo/simulate/route";
import { agentRuns, orders, payments } from "@/db/schema";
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

async function press() {
  const session = await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) });
  const headers = { cookie: `${SESSION_COOKIE}=${session}`, host: "localhost:3000", origin: site, "content-type": "application/x-www-form-urlencoded" };
  return POST(new NextRequest(`${site}/api/demo/simulate`, { method: "POST", headers, body: new URLSearchParams({ ref }) }));
}
const statusOf = async () => (await inStore((tx) => tx.select({ status: orders.status }).from(orders).where(eq(orders.code, "KTH-1012"))))[0]?.status;

it("melunasi pesanannya, menyuruh agen bekerja, lalu kembali ke halaman tagihannya", async () => {
  const answer = await press();
  expect(answer.status).toBe(303);
  expect(answer.headers.get("location")).toBe(`/bayar/${ref}`);
  expect(await statusOf()).toBe("paid");
  expect(scheduled).toHaveBeenCalledTimes(1);

  await scheduled.mock.calls[0]?.[0]();
  const [run] = await inStore((tx) => tx.select().from(agentRuns));
  expect(run?.triggerType).toBe("payment_event");
  expect(run?.status).not.toBe("queued");
});

it("yang ditekan dua kali tidak memulai pekerjaan kedua", async () => {
  await press();
  await press();
  expect(scheduled).toHaveBeenCalledTimes(1);
  expect(await inStore((tx) => tx.$count(agentRuns))).toBe(1);
});
