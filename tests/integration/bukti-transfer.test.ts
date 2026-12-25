import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { POST as send } from "@/app/api/sim/messages/route";
import { customers, files, messages, orders } from "@/db/schema";
import { env } from "@/lib/env";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";

const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const { storeId, inStore } = freshStore();
const FAJAR = "Fajar Nugroho"; // Belum membayar KTH-1014, Rp141.000.

const idOf = (name: string) => inStore(async (tx) => (await tx.select().from(customers).where(eq(customers.displayName, name)))[0]?.id ?? "");

async function attachProof(name: string) {
  const cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
  const body = JSON.stringify({ customerId: await idOf(name), text: "udah aku transfer ya kak", attachProof: true });
  const headers = { host: "localhost:3000", origin: "http://localhost:3000", cookie, "x-forwarded-for": `uji-${storeId()}` };
  return send(new NextRequest("http://localhost:3000/api/sim/messages", { method: "POST", headers, body }));
}

describe("melampirkan bukti transfer contoh", () => {
  it("gambarnya dibuat server untuk tagihan pelanggan itu, lalu terkirim bersama pesannya", async () => {
    const response = await attachProof(FAJAR);
    expect(response.status).toBe(200);
    const [file, ...others] = await inStore((tx) => tx.select().from(files));
    expect(others).toEqual([]);
    expect(file).toMatchObject({ kind: "transfer_proof", mime: "image/png", meta: { sample: { isProof: true, amountIdr: 141_000 } } });
    expect(file?.content.subarray(1, 4).toString()).toBe("PNG");
    expect((await response.json()).chat).toMatchObject([{ sender: "customer", text: "udah aku transfer ya kak", picture: `/api/files/${file?.id}` }]);
  });

  it.each([
    ["pelanggannya tidak punya tagihan yang belum dibayar", "Sari Wulandari", () => {}],
    ["fiturnya dimatikan", FAJAR, () => {
      const config = env();
      config.FEATURE_TRANSFER_PROOF = false;
      onTestFinished(() => void (config.FEATURE_TRANSFER_PROOF = true));
    }],
  ])("ditolak bila %s", async (_case, name, prepare) => {
    prepare();
    scheduled.mockClear();
    const response = await attachProof(name);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/\.$/);
    expect(await inStore((tx) => tx.$count(messages))).toBe(0);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("tagihan yang sudah dibayar tidak dibuatkan bukti", async () => {
    await inStore((tx) => tx.update(orders).set({ status: "cancelled" }).where(eq(orders.code, "KTH-1014")));
    expect((await attachProof(FAJAR)).status).toBe(409);
  });
});
