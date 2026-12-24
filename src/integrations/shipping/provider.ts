export type RateRequest = { originPostal: string; destPostal: string; weightGram: number; valueIdr: number };
export type RateQuote = { courier: string; service: string; costIdr: number; eta: string };

export interface ShippingProvider {
  name: "biteship" | "mock";
  // Daftar kosong berarti tidak ada kurir yang melayani tujuan itu.
  getRates(request: RateRequest): Promise<RateQuote[]>;
}
