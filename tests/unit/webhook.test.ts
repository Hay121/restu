import { describe, expect, it, vi } from "vitest";

const TOKEN = "token-dari-dasbor-xendit";
const SECRET = "rahasia-biteship-khusus-tes-unit";

// env() menyimpan hasilnya, jadi modulnya dimuat ulang untuk setiap konfigurasi.
async function load(variables: Record<string, string> = { XENDIT_WEBHOOK_TOKEN: TOKEN, BITESHIP_WEBHOOK_SECRET: SECRET }) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries(variables)) vi.stubEnv(name, value);
  return import("@/integrations/webhook");
}

describe("Xendit", () => {
  const news = (event: string, data: object = { payment_session_id: "ps-1" }) => JSON.stringify({ event, business_id: "bisnis-1", created: "2026-12-25T10:00:00Z", data });
  const read = async (body: string) => (await load()).xenditWebhook.read(body, new Headers());

  it.each([
    ["benar", { "x-callback-token": TOKEN }, true],
    ["salah", { "x-callback-token": `${TOKEN}x` }, false],
    ["kosong", { "x-callback-token": "" }, false],
    ["tidak ada", {}, false],
  ])("token %s", async (_case, headers, expected) => {
    expect((await load()).xenditWebhook.isGenuine(new Headers(headers as Record<string, string>))).toBe(expected);
  });

  it.each(["", "undefined"])("selama tokennya belum diisi, tidak ada kabar yang dipercaya: %j", async (token) => {
    expect((await load({})).xenditWebhook.isGenuine(new Headers({ "x-callback-token": token }))).toBe(false);
  });

  it.each([
    ["payment_session.completed", { payment_session_id: "ps-1", amount: 1 }, { eventId: "payment_session.completed:ps-1", kind: "payment", providerRef: "ps-1" }],
    ["payment_session.expired", { payment_session_id: "ps-1" }, { eventId: "payment_session.expired:ps-1", kind: "payment", providerRef: "ps-1" }],
    ["refund.succeeded", { refund_id: "rfd-1", payment_id: "py-1" }, { eventId: "refund.succeeded:rfd-1", kind: "refund", providerRef: "rfd-1" }],
    ["refund.failed", { refund_id: "rfd-1", payment_id: "py-1" }, { eventId: "refund.failed:rfd-1", kind: "refund", providerRef: "rfd-1" }],
  ])("%s: hanya rujukannya yang diambil", async (event, data, expected) => {
    expect(await read(news(event, data))).toEqual(expected);
  });

  it("kabar yang dikirim ulang dikenali, walau waktu kirimnya berbeda", async () => {
    const later = news("payment_session.completed").replace("10:00:00", "10:15:00");
    expect(await read(later)).toEqual(await read(news("payment_session.completed")));
  });

  it.each([
    ["kejadian yang tidak dipakai", news("payment.capture")],
    ["tanpa rujukan", news("payment_session.completed", {})],
    ["rujukan kosong", news("payment_session.completed", { payment_session_id: "" })],
    ["badan kosong", ""],
    ["bukan JSON", "<html>"],
    ["JSON yang bukan kabar", "[]"],
  ])("%s diabaikan", async (_case, body) => {
    expect(await read(body)).toBeNull();
  });
});

describe("Biteship", () => {
  const news = (event: string, more = {}) => JSON.stringify({ event, order_id: "kiriman-1", status: "picked", ...more });
  const read = async (body: string, headers: Record<string, string> = { "X-Biteship-Delivery-Id": "kirim-1" }) =>
    (await load()).biteshipWebhook.read(body, new Headers(headers));

  it("rahasianya dicari di header yang dipilih sendiri", async () => {
    const usual = (await load()).biteshipWebhook;
    expect(usual.isGenuine(new Headers({ "X-Restu-Biteship": SECRET }))).toBe(true);
    expect(usual.isGenuine(new Headers({ "X-Restu-Biteship": "salah" }))).toBe(false);
    expect(usual.isGenuine(new Headers({ "X-Kabar-Toko": SECRET }))).toBe(false);

    const renamed = (await load({ BITESHIP_WEBHOOK_SECRET: SECRET, BITESHIP_WEBHOOK_HEADER: "X-Kabar-Toko" })).biteshipWebhook;
    expect(renamed.isGenuine(new Headers({ "x-kabar-toko": SECRET }))).toBe(true);
    expect(renamed.isGenuine(new Headers({ "x-restu-biteship": SECRET }))).toBe(false);
  });

  it("selama rahasianya belum diisi, tidak ada kabar yang dipercaya", async () => {
    const { biteshipWebhook } = await load({});
    expect(biteshipWebhook.isGenuine(new Headers({ "x-restu-biteship": "" }))).toBe(false);
    expect(biteshipWebhook.isGenuine(new Headers())).toBe(false);
  });

  it.each(["order.status", "order.waybill_id"])("%s menunjuk satu kiriman", async (event) => {
    expect(await read(news(event))).toEqual({ eventId: "kirim-1", kind: "shipment", providerRef: "kiriman-1" });
  });

  it("tanpa nomor kiriman, kabar dikenali dari isinya", async () => {
    const [first, again, other] = [await read(news("order.status"), {}), await read(news("order.status"), {}), await read(news("order.status", { status: "delivered" }), {})];
    expect(first?.eventId).toMatch(/^[a-f0-9]{64}$/);
    expect(again).toEqual(first);
    expect(other?.eventId).not.toBe(first?.eventId);
  });

  // Saat webhook didaftarkan, Biteship mencobanya dengan badan yang benar-benar kosong.
  it.each([
    ["percobaan saat pendaftaran", ""],
    ["perubahan harga", news("order.price")],
    ["tanpa rujukan", JSON.stringify({ event: "order.status" })],
    ["bukan JSON", "<html>"],
  ])("%s diabaikan", async (_case, body) => {
    expect(await read(body)).toBeNull();
  });
});
