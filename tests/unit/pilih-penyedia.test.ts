import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLink, paymentProvider } from "@/integrations/payments";
import { mockPayments } from "@/integrations/payments/mock";
import { xenditPayments } from "@/integrations/payments/xendit";
import * as logger from "@/lib/logger";
import { answerWith, timeout, type Reply } from "./penyedia-tiruan";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
vi.stubEnv("ALLOW_SIM_FALLBACK", "true");
vi.stubEnv("PAYMENT_PROVIDER", "xendit");
vi.stubEnv("XENDIT_SECRET_KEY", "xnd_development_uji");
vi.stubEnv("XENDIT_WEBHOOK_TOKEN", "token-uji");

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
