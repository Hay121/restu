import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLink, paymentProvider } from "@/integrations/payments";
import { mockPayments } from "@/integrations/payments/mock";
import { xenditPayments } from "@/integrations/payments/xendit";
import { bookCourier, getPriceAgain, getRates, providerOf, shippingProvider } from "@/integrations/shipping";
import { biteshipShipping } from "@/integrations/shipping/biteship";
import { mockShipping, SIMULATED_COURIER } from "@/integrations/shipping/mock";
import * as logger from "@/lib/logger";
import { answerWith, timeout, type Reply } from "./penyedia-tiruan";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
vi.stubEnv("ALLOW_SIM_FALLBACK", "true");
vi.stubEnv("PAYMENT_PROVIDER", "xendit");
vi.stubEnv("XENDIT_SECRET_KEY", "xnd_development_uji");
vi.stubEnv("XENDIT_WEBHOOK_TOKEN", "token-uji");
vi.stubEnv("SHIPPING_PROVIDER", "biteship");
vi.stubEnv("BITESHIP_API_KEY", "biteship_test.uji");
vi.stubEnv("BITESHIP_WEBHOOK_SECRET", "rahasia-webhook-khusus-tes-unit-1");

beforeEach(() => {
  vi.spyOn(logger, "logError").mockImplementation(() => {});
});

describe("pembayaran", () => {
  const request = { orderCode: "KTH-1012", amountIdr: 185_000, expiresAt: new Date("2026-12-29T03:00:00Z"), idemKey: "pesanan-1:185000" };

  it("tagihan ditanyakan ke penyedia yang menerbitkannya", () => {
    expect(paymentProvider("xendit")).toBe(xenditPayments);
    expect(paymentProvider("mock")).toBe(mockPayments);
  });

  it("tautan dibuat di penyedia yang dipilih", async () => {
    answerWith([201, { payment_session_id: "ps-1", payment_link_url: "https://dev.xen.to/a" }]);
    expect(await createLink(request)).toEqual({ provider: "xendit", providerRef: "ps-1", url: "https://dev.xen.to/a" });
  });

  // Tautan yang jawabannya hilang belum pernah dikirim ke pelanggan, jadi simulasi tidak membuat tagihan ganda.
  it.each<[string, Reply]>([
    ["kuncinya salah", [401, { error_code: "INVALID_API_KEY" }]],
    ["permintaannya ditolak", [400, { error_code: "INVALID_EXPIRY_DATE" }]],
    ["jawabannya hilang", timeout()],
  ])("tautan simulasi menggantikannya bila %s, dan labelnya jujur", async (_case, reply) => {
    answerWith(reply, reply, reply);
    expect(await createLink(request)).toEqual({ provider: "mock", ...(await mockPayments.createLink(request)) });
  });
});

describe("kurir", () => {
  const trip = { originPostal: "16122", destPostal: "12810", weightGram: 460, valueIdr: 170_000 };
  const party = { name: "Toko", phone: "0812-0000-0100", address: "Jl. Contoh No. 1", postalCode: "16122" };
  const booking = { orderCode: "KTH-1012", courier: "jne", service: "reg", from: party, to: party, items: [], idemKey: "kurir:pesanan-1:1" };

  it("kiriman ditanyakan ke penyedia yang memesankannya", () => {
    expect(shippingProvider("biteship")).toBe(biteshipShipping);
    expect(shippingProvider("mock")).toBe(mockShipping);
  });

  it("ongkir ditanyakan ke penyedia yang dipilih, dan daftar kosong adalah jawaban", async () => {
    answerWith([200, { success: true, pricing: [] }]);
    expect(await getRates(trip)).toEqual({ provider: "biteship", rates: [] });
  });

  it("ongkir simulasi menggantikannya bila Biteship tidak bisa dihubungi", async () => {
    answerWith(timeout(), timeout(), timeout());
    expect(await getRates(trip)).toEqual({ provider: "mock", rates: await mockShipping.getRates(trip) });
  });

  it("kurir dipesan di penyedia yang memberi tarifnya", async () => {
    const real = answerWith([200, { success: true, id: "kiriman-1", courier: null }]);
    expect([providerOf("jne"), providerOf(SIMULATED_COURIER)]).toEqual(["biteship", "mock"]);
    expect(await bookCourier("biteship", booking, { mayReplace: true })).toEqual({ provider: "biteship", providerRef: "kiriman-1", waybill: null });
    expect(real).toHaveLength(1);

    const simulated = answerWith();
    expect(await bookCourier("mock", { ...booking, courier: SIMULATED_COURIER }, { mayReplace: true })).toMatchObject({ provider: "mock" });
    expect(simulated).toEqual([]);
  });

  it("kurir simulasi menggantikan yang pasti belum dipesan, tidak pernah yang belum pasti", async () => {
    answerWith([402, { success: false, code: 40200000 }]);
    expect(await bookCourier("biteship", booking, { mayReplace: true })).toMatchObject({ provider: "mock" });
    // Percobaan sebelumnya tidak terjawab, jadi kurir aslinya mungkin sudah berangkat.
    answerWith([402, { success: false, code: 40200000 }]);
    await expect(bookCourier("biteship", booking, { mayReplace: false })).rejects.toMatchObject({ kind: "unavailable" });

    answerWith(timeout(), timeout(), timeout());
    await expect(bookCourier("biteship", booking, { mayReplace: true })).rejects.toMatchObject({ kind: "uncertain" });
  });

  describe("harga lama yang ditanyakan lagi sebelum memesan", () => {
    const chosen = { courier: "jne", service: "reg", paidIdr: 12_000 };
    const pricing = [{ courier_code: "jne", courier_service_code: "reg", type: "reg", price: 15_000, shipment_duration_range: "1 - 2", shipment_duration_unit: "days" }];

    it("yang dipakai harga untuk layanan yang sama, dari penyedia yang sama", async () => {
      answerWith([200, { success: true, pricing }]);
      expect(await getPriceAgain(chosen, trip, { mayReplace: true })).toEqual({ provider: "biteship", costIdr: 15_000 });
      answerWith([200, { success: true, pricing }]);
      expect(await getPriceAgain({ ...chosen, service: "yes" }, trip, { mayReplace: true })).toEqual({ provider: "biteship", costIdr: null });
    });

    it("bila Biteship mati, harganya dianggap tetap karena pemesanannya juga simulasi", async () => {
      answerWith(timeout(), timeout(), timeout());
      expect(await getPriceAgain(chosen, trip, { mayReplace: true })).toEqual({ provider: "mock", costIdr: 12_000 });
      answerWith(timeout(), timeout(), timeout());
      await expect(getPriceAgain(chosen, trip, { mayReplace: false })).rejects.toMatchObject({ kind: "unavailable" });
    });
  });
});
