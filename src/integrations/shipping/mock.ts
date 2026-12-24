import type { RateQuote, ShippingProvider } from "./provider.ts";

type Zone = { perKgIdr: number; eta: string };

// Tarif karangan untuk kiriman dari Bogor, menurut awalan kode pos tujuan. Yang dipakai awalan terpanjang.
const ZONES: Record<string, Zone> = {
  "16": { perKgIdr: 10_000, eta: "1-2 hari" }, // Bogor
  "164": { perKgIdr: 12_000, eta: "1-2 hari" }, // Depok
  "165": { perKgIdr: 12_000, eta: "1-2 hari" },
  "1": { perKgIdr: 12_000, eta: "1-2 hari" }, // Jakarta
  "15": { perKgIdr: 13_000, eta: "2-3 hari" }, // Tangerang
  "17": { perKgIdr: 13_000, eta: "2-3 hari" }, // Bekasi
  "40": { perKgIdr: 14_000, eta: "2-3 hari" }, // Bandung
  "4": { perKgIdr: 22_000, eta: "2-4 hari" }, // Jawa selebihnya
  "5": { perKgIdr: 22_000, eta: "2-4 hari" },
  "6": { perKgIdr: 22_000, eta: "2-4 hari" },
  "2": { perKgIdr: 35_000, eta: "3-5 hari" }, // Sumatra
  "3": { perKgIdr: 35_000, eta: "3-5 hari" },
  "7": { perKgIdr: 40_000, eta: "3-6 hari" }, // Kalimantan
  "8": { perKgIdr: 40_000, eta: "3-6 hari" }, // Bali dan Nusa Tenggara
  "9": { perKgIdr: 48_000, eta: "4-7 hari" }, // Sulawesi, Maluku, Papua
};

const INSTANT = { postalPrefix: "16", maxGram: 5_000, costIdr: 18_000, eta: "hari ini, 2-4 jam" };
const FREE_GRAM = 300; // Kelebihan sampai 300 gram belum dihitung satu kilogram lagi.

export const mockShipping: ShippingProvider = {
  name: "mock",
  async getRates({ destPostal, weightGram }) {
    const zone = [3, 2, 1].map((length) => ZONES[destPostal.slice(0, length)]).find(Boolean);
    if (!zone) return [];

    const kilograms = Math.max(1, Math.ceil((weightGram - FREE_GRAM) / 1_000));
    const rates: RateQuote[] = [
      { courier: "simulasi", service: "reguler", costIdr: zone.perKgIdr * kilograms, eta: zone.eta },
    ];
    if (destPostal.startsWith(INSTANT.postalPrefix) && weightGram <= INSTANT.maxGram) {
      rates.push({ courier: "simulasi", service: "instan", costIdr: INSTANT.costIdr, eta: INSTANT.eta });
    }
    return rates;
  },
};
