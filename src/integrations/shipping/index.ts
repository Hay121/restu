import { env } from "../../lib/env.ts";
import { withFallback } from "../fallback.ts";
import { mockShipping, SIMULATED_COURIER } from "./mock.ts";
import type { BookingRequest, RateRequest, ShippingProvider } from "./provider.ts";

export function shippingProvider(name: ShippingProvider["name"]): ShippingProvider {
  if (name === "mock") return mockShipping;
  throw new Error(`Penyedia kurir ${name} baru tersedia mulai M3. Pakai SHIPPING_PROVIDER=mock.`);
}

export const getRates = (request: RateRequest) =>
  withFallback({ chosen: shippingProvider(env().SHIPPING_PROVIDER), simulation: mockShipping }, async (provider) => ({ rates: await provider.getRates(request) }));

// Kurir dipesan di penyedia yang memberi tarifnya. Pemesanan yang belum pasti sampai tidak dipindahkan ke simulasi: kurir
// aslinya mungkin sudah berangkat.
export const bookCourier = (request: BookingRequest) =>
  withFallback({ chosen: shippingProvider(request.courier === SIMULATED_COURIER ? "mock" : "biteship"), simulation: mockShipping }, (provider) => provider.book(request));
