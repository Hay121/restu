import { mockShipping } from "./mock.ts";
import type { ShippingProvider } from "./provider.ts";

export function shippingProvider(name: ShippingProvider["name"]): ShippingProvider {
  if (name === "mock") return mockShipping;
  throw new Error(`Penyedia kurir ${name} baru tersedia mulai M3. Pakai SHIPPING_PROVIDER=mock.`);
}
