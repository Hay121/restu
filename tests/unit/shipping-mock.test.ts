import { describe, expect, it } from "vitest";
import { mockShipping } from "@/integrations/shipping/mock";
import type { BookingRequest } from "@/integrations/shipping/provider";

const parcel = { originPostal: "16122", weightGram: 630, valueIdr: 192_000 };

const costOf = async (destPostal: string, service: string, weightGram = parcel.weightGram) =>
  (await mockShipping.getRates({ ...parcel, destPostal, weightGram })).find((rate) => rate.service === service)?.costIdr;

describe("tarif simulasi", () => {
  // Sama dengan ongkir di pesanan contoh (src/db/seed/data.ts), supaya data demo tidak bertentangan.
  it.each([
    ["Bogor", "16680", 10_000],
    ["Jakarta", "12810", 12_000],
    ["Depok", "16424", 12_000],
    ["Tangerang", "15117", 13_000],
    ["Bandung", "40132", 14_000],
    ["Surabaya", "60281", 22_000],
    ["Makassar", "90111", 48_000],
  ])("%s (%s) reguler", async (_city, postalCode, costIdr) => {
    expect(await costOf(postalCode, "reguler")).toBe(costIdr);
  });

  it("naik per kilogram, dengan kelonggaran 300 gram", async () => {
    expect(await costOf("12810", "reguler", 1_300)).toBe(12_000);
    expect(await costOf("12810", "reguler", 1_301)).toBe(24_000);
  });

  it("instan hanya untuk kode pos berawalan 16 dan paling berat 5 kg", async () => {
    expect(await costOf("16122", "instan", 2_200)).toBe(18_000);
    expect(await costOf("16122", "instan", 5_001)).toBeUndefined();
    expect(await costOf("12810", "instan")).toBeUndefined();
  });

  it("tidak menawarkan apa pun untuk kode pos yang tidak ada", async () => {
    expect(await mockShipping.getRates({ ...parcel, destPostal: "00000" })).toEqual([]);
  });
});

describe("pemesanan simulasi", () => {
  const party = { name: "Kopi Tepi Hujan", phone: "0812-0000-0100", address: "Jl. Contoh No. 1", postalCode: "16122" };
  const booking: BookingRequest = {
    orderCode: "KTH-1016",
    courier: "simulasi",
    service: "reguler",
    from: party,
    to: { ...party, name: "Sari", postalCode: "12810" },
    items: [{ name: "Halimun", qty: 2, weightGram: 230, valueIdr: 85_000 }],
    idemKey: "pesanan-1",
  };

  it("kunci yang sama tidak memanggil dua kurir, dan resinya terlihat sebagai simulasi", async () => {
    const first = await mockShipping.book(booking);
    expect(first).toEqual({ providerRef: expect.stringMatching(/^mock-[0-9a-f]{32}$/), waybill: expect.stringMatching(/^SIM-\d{8}$/) });
    expect(await mockShipping.book(booking)).toEqual(first);
    expect(await mockShipping.book({ ...booking, idemKey: "pesanan-2" })).not.toEqual(first);
  });

  it.each([
    [{}, "booked", "cancelled"],
    [{ mock_status: "aneh" }, "booked", "cancelled"],
    [{ mock_status: "cancelled" }, "cancelled", "cancelled"],
    [{ mock_status: "in_transit" }, "in_transit", "too_late"],
    [{ mock_status: "delivered" }, "delivered", "too_late"],
  ])("membaca status dari catatan simulasi, dan hanya yang belum dijemput bisa dibatalkan: %j", async (raw, status, outcome) => {
    const parcel = { providerRef: "mock-1", raw };
    expect(await mockShipping.getStatus(parcel)).toMatchObject({ status, note: expect.stringMatching(/\S/) });
    expect(await mockShipping.cancel(parcel)).toBe(outcome);
  });
});
