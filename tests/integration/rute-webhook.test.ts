import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/[provider]/route";
import { agentRuns, messages, orders, payments, shipments, webhookEvents } from "@/db/schema";
import { createBill } from "@/domain/payments/bill";
import { biteshipShipping } from "@/integrations/shipping/biteship";
import { xenditPayments } from "@/integrations/payments/xendit";
import * as config from "@/lib/env";
import { addHours } from "@/lib/time";
import { freshStore, saveDraft } from "./agent-helpers";

const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const { inStore, storeId, say, readChat } = freshStore();
const XENDIT_TOKEN = "token-webhook-khusus-tes", BITESHIP_SECRET = "rahasia-webhook-biteship-khusus-tes";
let REF = "";
let getStatus = vi.spyOn(xenditPayments, "getStatus");

// Pesanan Sari sudah ditagih lewat Xendit.
beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const real = config.env();
  vi.spyOn(config, "env").mockReturnValue({ ...real, XENDIT_WEBHOOK_TOKEN: XENDIT_TOKEN, BITESHIP_WEBHOOK_SECRET: BITESHIP_SECRET });
  getStatus = vi.spyOn(xenditPayments, "getStatus").mockResolvedValue("paid");
  REF = `ps-${storeId()}`;
  const { conversationId } = await say("Halimun satu ya, kirim ke Surabaya", "Sari Wulandari");
  await inStore((tx) => tx.update(messages).set({ answeredAt: new Date() }));
  const order = await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: "Sari Wulandari" }));
  await inStore((tx) =>
    createBill(tx, { tenantId: storeId(), orderId: order.id, amountIdr: order.totalIdr, expiresAt: addHours(new Date(), 96), provider: "xendit", providerRef: REF, url: "https://uji" }),
  );
});

const send = (provider: string, body: unknown, headers: Record<string, string>) =>
  POST(new Request(`http://localhost:3000/api/webhooks/${provider}`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ provider }) });
const paid = (reference = REF, event = "payment_session.completed") => ({ event, data: { payment_session_id: reference, status: "COMPLETED" } });
const fromXendit = { "x-callback-token": XENDIT_TOKEN };
const finish = async () => {
  for (const [work] of scheduled.mock.calls.splice(0)) await work();
};
const inbox = () => inStore((tx) => tx.select().from(webhookEvents));
const orderStatus = async () => (await inStore((tx) => tx.select({ status: orders.status }).from(orders).innerJoin(payments, eq(payments.orderId, orders.id)).where(eq(payments.providerRef, REF))))[0]?.status;

describe("kabar dari Xendit", () => {
  it("dijawab sebelum diproses, lalu pesanannya lunas dan agen mengurusnya", async () => {
    const response = await send("xendit", paid(), fromXendit);
    expect(response.status).toBe(200);
    expect(await orderStatus()).toBe("awaiting_payment");
    expect(getStatus).not.toHaveBeenCalled();

    await finish();
    expect(getStatus).toHaveBeenCalledOnce();
    expect(await orderStatus()).toBe("processing");
    expect((await inbox())[0]?.processedAt).not.toBeNull();
    expect((await readChat()).at(-1)?.body).toContain("Nomor resi:");
  });

  it("dikirim dua kali pun hanya dikerjakan sekali (E-04)", async () => {
    for (const attempt of [1, 2, 3]) expect((await send("xendit", paid(), fromXendit)).status, `kiriman ke-${attempt}`).toBe(200);
    await finish();
    expect(await inbox()).toHaveLength(1);
    expect(await inStore((tx) => tx.$count(agentRuns, eq(agentRuns.scope, "event")))).toBe(1);
  });

  it("isinya tidak dipercaya: yang menentukan jawaban Xendit saat ditanya balik (INV-05)", async () => {
    getStatus.mockResolvedValue("pending");
    await send("xendit", paid(), fromXendit);
    await finish();
    expect(await orderStatus()).toBe("awaiting_payment");
  });

  it.each([
    ["tanpa token", {}],
    ["tokennya salah", { "x-callback-token": `${XENDIT_TOKEN}x` }],
    ["tokennya di header lain", { authorization: XENDIT_TOKEN }],
  ])("ditolak: %s", async (_case, headers) => {
    const response = await send("xendit", paid(), headers as Record<string, string>);
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain(XENDIT_TOKEN);
    expect(await inbox()).toEqual([]);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("nomor yang belum dikenal dijawab gagal, supaya dikirim lagi", async () => {
    expect((await send("xendit", paid("ps-tidak-ada"), fromXendit)).status).toBe(404);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it.each([["kejadian yang tidak dipakai", paid("x", "payment.capture")], ["bukan JSON", "bukan json"]])("dilewati dengan jawaban berhasil: %s", async (_case, body) => {
    expect((await send("xendit", body, fromXendit)).status).toBe(200);
    expect(scheduled).not.toHaveBeenCalled();
  });
});

describe("kabar dari Biteship", () => {
  const fromBiteship = { "x-restu-biteship": BITESHIP_SECRET };

  it("percobaan saat didaftarkan, yang badannya kosong, dijawab berhasil", async () => {
    expect((await send("biteship", "", fromBiteship)).status).toBe(200);
    expect((await send("biteship", "", {})).status).toBe(401);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("memajukan pesanannya, dan pelanggan dikabari", async () => {
    await send("xendit", paid(), fromXendit);
    await finish();
    const parcelRef = `kiriman-${storeId()}`;
    await inStore((tx) => tx.update(shipments).set({ provider: "biteship", providerRef: parcelRef, courier: "jne", service: "reg" }).where(eq(shipments.status, "booked")));
    vi.spyOn(biteshipShipping, "getStatus").mockResolvedValue({ status: "in_transit", waybill: "JNE-123", note: "Paket sudah dijemput kurir" });
    expect((await send("biteship", { event: "order.status", order_id: parcelRef, status: "picked" }, { ...fromBiteship, "x-biteship-delivery-id": `d-${storeId()}` })).status).toBe(200);
    await finish();
    expect(await orderStatus()).toBe("shipped");
    expect((await readChat()).at(-1)?.body).toContain("JNE-123");
  });
});

it("penyedia lain tidak punya alamat", async () => {
  expect((await send("mock", paid(), fromXendit)).status).toBe(404);
  expect((await send("telepon", {}, {})).status).toBe(404);
});
