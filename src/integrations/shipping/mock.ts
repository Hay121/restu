import { referenceFor } from "../simulation.ts";
import type { Parcel, ParcelState, RateQuote, ShippingProvider } from "./provider.ts";

export const SIMULATED_COURIER = "simulasi";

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

const NOTES: Record<ParcelState["status"], string> = {
  booked: "Menunggu dijemput kurir",
  in_transit: "Sedang diantar kurir",
  delivered: "Sudah diterima",
  cancelled: "Dibatalkan kurir",
};

// Penyedia simulasi tidak punya server sendiri. Catatannya dititipkan di kolom shipments.raw:
// { mock_status: "in_transit" } berarti "menurut penyedia, paketnya sedang diantar".
const statusOf = ({ raw }: Parcel) => (Object.keys(NOTES) as (keyof typeof NOTES)[]).find((status) => status === raw.mock_status) ?? "booked";

export const mockShipping: ShippingProvider = {
  name: "mock",
  async getRates({ destPostal, weightGram }) {
    const zone = [3, 2, 1].map((length) => ZONES[destPostal.slice(0, length)]).find(Boolean);
    if (!zone) return [];

    const kilograms = Math.max(1, Math.ceil((weightGram - FREE_GRAM) / 1_000));
    const rates: RateQuote[] = [
      { courier: SIMULATED_COURIER, service: "reguler", costIdr: zone.perKgIdr * kilograms, eta: zone.eta },
    ];
    if (destPostal.startsWith(INSTANT.postalPrefix) && weightGram <= INSTANT.maxGram) {
      rates.push({ courier: SIMULATED_COURIER, service: "instan", costIdr: INSTANT.costIdr, eta: INSTANT.eta });
    }
    return rates;
  },
  async book({ idemKey }) {
    const reference = referenceFor(`kurir:${idemKey}`);
    return { providerRef: `mock-${reference}`, waybill: `SIM-${String(Number.parseInt(reference.slice(0, 8), 16) % 100_000_000).padStart(8, "0")}` };
  },
  async getStatus(parcel) {
    const status = statusOf(parcel);
    return { status, waybill: null, note: NOTES[status] };
  },
  async cancel(parcel) {
    return ["booked", "cancelled"].includes(statusOf(parcel)) ? "cancelled" : "too_late";
  },
};
