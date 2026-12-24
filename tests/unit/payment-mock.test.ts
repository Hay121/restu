import { expect, it } from "vitest";
import { mockPayments } from "@/integrations/payments/mock";

const bill = {
  orderCode: "KTH-1016",
  amountIdr: 204_000,
  expiresAt: new Date("2026-12-28T00:00:00Z"),
};

it("memberi tautan yang sama untuk kunci idempotensi yang sama", async () => {
  const first = await mockPayments.createLink({ ...bill, idemKey: "pesanan-1:204000" });
  const again = await mockPayments.createLink({ ...bill, idemKey: "pesanan-1:204000" });
  const other = await mockPayments.createLink({ ...bill, idemKey: "pesanan-1:182000" });

  expect(again).toEqual(first);
  expect(other.providerRef).not.toBe(first.providerRef);
  expect(first.url).toBe(`/bayar/${first.providerRef}`);
});

it("tautannya tidak bisa ditebak dari kunci idempotensi", async () => {
  const { providerRef } = await mockPayments.createLink({ ...bill, idemKey: "pesanan-1:204000" });
  expect(providerRef).toMatch(/^mock-[0-9a-f]{32}$/);
  expect(providerRef).not.toContain("pesanan-1");
});

it.each([
  [{ mock_status: "paid" }, "paid"],
  [{}, "pending"],
  [{ mock_status: "aneh" }, "pending"],
])("membaca status dari catatan simulasi: %j", async (raw, status) => {
  expect(await mockPayments.getStatus({ providerRef: "mock-1", raw })).toBe(status);
});
