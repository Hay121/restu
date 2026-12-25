import { env } from "../../lib/env.ts";
import type { FailureKind } from "../errors.ts";
import { withFallback } from "../fallback.ts";
import { biteshipShipping } from "./biteship.ts";
import { mockShipping, SIMULATED_COURIER } from "./mock.ts";
import type { BookingRequest, RateRequest, ShippingProvider } from "./provider.ts";

const PROVIDERS: Record<ShippingProvider["name"], ShippingProvider> = { biteship: biteshipShipping, mock: mockShipping };

// Kiriman lama selalu ditanyakan ke penyedia yang memesankannya.
export const shippingProvider = (name: ShippingProvider["name"]) => PROVIDERS[name];

export const getRates = (request: RateRequest) =>
  withFallback({ chosen: shippingProvider(env().SHIPPING_PROVIDER), simulation: mockShipping }, async (provider) => ({ rates: await provider.getRates(request) }));

// Kurir dipesan di penyedia yang dulu memberi tarifnya.
export const providerOf = (courier: string): ShippingProvider["name"] => (courier === SIMULATED_COURIER ? "mock" : "biteship");

// mayReplace: false bila pemesanan sebelumnya tidak terjawab. Kurir aslinya mungkin sudah berangkat, jadi sejak itu simulasi
// tidak boleh menggantikannya lagi.
type Replacing = { mayReplace: boolean };
const replacedWhen = ({ mayReplace }: Replacing): FailureKind[] => (mayReplace ? ["unavailable"] : []);

type OldChoice = { courier: string; service: string; paidIdr: number };

// Harga sekarang untuk layanan yang dulu dipilih pelanggan. null berarti layanannya tidak ada lagi. Bila penyedianya mati dan
// boleh diganti simulasi, harganya dianggap tetap, karena pemesanannya nanti juga hanya simulasi.
export function getPriceAgain({ courier, service, paidIdr }: OldChoice, request: RateRequest, replacing: Replacing) {
  const chosen = shippingProvider(providerOf(courier));
  return withFallback({ chosen, simulation: mockShipping, when: replacedWhen(replacing) }, async (provider): Promise<{ costIdr: number | null }> => {
    if (provider !== chosen) return { costIdr: paidIdr };
    const rates = await provider.getRates(request);
    return { costIdr: rates.find((rate) => rate.courier === courier && rate.service === service)?.costIdr ?? null };
  });
}

export const bookCourier = (name: ShippingProvider["name"], request: BookingRequest, replacing: Replacing) =>
  withFallback({ chosen: shippingProvider(name), simulation: mockShipping, when: replacedWhen(replacing) }, (provider) => provider.book(request));
