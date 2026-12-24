import { describe, expect, it } from "vitest";
import { mockShipping } from "@/integrations/shipping/mock";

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
