import { z } from "zod";
import { attachProducts } from "../../domain/catalog/find.ts";
import { BusinessError } from "../../domain/errors.ts";
import { allowsService } from "../../domain/shipping/constraints.ts";
import { findQuotes, measureParcel, requireDeliverable, saveQuotes, type Line } from "../../domain/shipping/quotes.ts";
import { getRates } from "../../integrations/shipping/index.ts";
import { env } from "../../lib/env.ts";
import { formatRupiah } from "../../lib/money.ts";
import { item, postalCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

const SHOWN = 8; // Beberapa kurir bisa menawarkan puluhan layanan, sedangkan hasil tool harus ringkas untuk model.

// Layanan yang boleh membawa semua barangnya.
const fitting = <Option extends { service: string }>(options: Option[], lines: Line[]) =>
  options.filter(({ service }) => lines.every(({ product }) => allowsService(product, service)));

export const checkShippingRates = defineTool({
  name: "check_shipping_rates",
  label: "Cek ongkir",
  description:
    "Menanyakan ongkir untuk sekumpulan barang ke satu kode pos. Berat paket dihitung sistem. " +
    "Hasilnya pilihan kurir, masing-masing dengan quote_id untuk menyimpan draf pesanannya. Ulangi bila barang atau tujuannya berubah.",
  input: z.object({ reason, items: z.array(item).min(1).max(20), postal_code: postalCode }),
  risk: "read",
  scopes: ["customer", "mission"],
  source: "kurir",
  async load(tx, { items, postal_code: destPostal }, { originPostal, now }) {
    const lines = await attachProducts(tx, items);
    requireDeliverable(lines, destPostal);
    const { weightGram, valueIdr } = measureParcel(lines);
    const provider = env().SHIPPING_PROVIDER;
    const trip = { originPostal, destPostal, weightGram };
    return { lines, trip, valueIdr, provider, saved: await findQuotes(tx, { provider, ...trip }, now) };
  },
  // Yang disimpan bisa berasal dari paket lain seberat ini, jadi hanya dipakai bila ada yang cocok untuk semua barangnya.
  async callOut({ facts: { lines, trip, valueIdr, provider, saved } }) {
    return fitting(saved, lines).length > 0 ? { provider, rates: null } : getRates({ ...trip, valueIdr });
  },
  async run(tx, { facts: { lines, trip, saved }, external: { provider, rates }, ctx: { tenantId, now } }) {
    if (rates && fitting(rates, lines).length === 0) {
      const advice = rates.length > 0 ? " Layanan yang ada tidak cocok untuk salah satu barangnya. Kalau paketnya berat, coba jumlah yang lebih sedikit." : "";
      throw new BusinessError("NOT_DELIVERABLE", `Tidak ada kurir untuk paket ${trip.weightGram} gram ini ke kode pos ${trip.destPostal}.${advice}`);
    }
    const quotes = rates ? await saveQuotes(tx, { tenantId, provider, ...trip }, rates, now) : saved;
    const options = fitting(quotes, lines).toSorted((a, b) => a.costIdr - b.costIdr);
    return {
      ...(provider === "mock" && { simulated: true }),
      weight_gram: trip.weightGram,
      options: options.slice(0, SHOWN).map(({ id, courier, service, costIdr, eta }) => ({ quote_id: id, courier, service, cost_idr: costIdr, eta })),
      ...(options.length > SHOWN && { more_expensive_options: options.length - SHOWN }),
    };
  },
  describe({ postal_code }, output) {
    const nameOf = ({ courier, service }: { courier: string; service: string }) => (output?.simulated ? service : `${courier} ${service}`);
    const options = output?.options.map((option) => `${nameOf(option)} ${formatRupiah(option.cost_idr)}`);
    return `Ongkir ke ${postal_code}${options ? `: ${options.join(", ")}` : ""}`;
  },
});
