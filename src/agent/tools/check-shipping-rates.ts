import { z } from "zod";
import { attachProducts } from "../../domain/catalog/find.ts";
import { BusinessError } from "../../domain/errors.ts";
import { allowsService } from "../../domain/shipping/constraints.ts";
import { measureParcel, requireDeliverable, saveQuotes } from "../../domain/shipping/quotes.ts";
import { shippingProvider } from "../../integrations/shipping/index.ts";
import { env } from "../../lib/env.ts";
import { formatRupiah } from "../../lib/money.ts";
import { item, postalCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

export const checkShippingRates = defineTool({
  name: "check_shipping_rates",
  label: "Cek ongkir",
  description:
    "Menanyakan ongkir untuk sekumpulan barang ke satu kode pos. Berat paket dihitung sistem. " +
    "Hasilnya pilihan kurir, masing-masing dengan quote_id untuk upsert_draft_order. Ulangi bila barang atau tujuannya berubah.",
  input: z.object({ reason, items: z.array(item).min(1).max(20), postal_code: postalCode }),
  risk: "read",
  scopes: ["customer", "mission"],
  source: "kurir",
  async load(tx, { items, postal_code }) {
    const lines = await attachProducts(tx, items);
    requireDeliverable(lines, postal_code);
    return { lines, destPostal: postal_code, ...measureParcel(lines) };
  },
  async callOut({ facts: { destPostal, weightGram, valueIdr }, ctx: { originPostal } }) {
    return shippingProvider(env().SHIPPING_PROVIDER).getRates({ originPostal, destPostal, weightGram, valueIdr });
  },
  async run(tx, { facts, external: rates, ctx }) {
    const usable = rates.filter((rate) => facts.lines.every(({ product }) => allowsService(product, rate.service)));
    if (usable.length === 0) {
      const advice = rates.length > 0 ? " Coba jumlah yang lebih sedikit." : "";
      throw new BusinessError("NOT_DELIVERABLE", `Tidak ada kurir untuk paket ${facts.weightGram} gram ini ke kode pos ${facts.destPostal}.${advice}`);
    }
    const quotes = await saveQuotes(
      tx,
      {
        tenantId: ctx.tenantId,
        provider: env().SHIPPING_PROVIDER,
        originPostal: ctx.originPostal,
        destPostal: facts.destPostal,
        weightGram: facts.weightGram,
      },
      usable,
      ctx.now,
    );
    return {
      ...(env().SHIPPING_PROVIDER === "mock" && { simulated: true }),
      weight_gram: facts.weightGram,
      options: quotes.map(({ id, courier, service, costIdr, eta }) => ({ quote_id: id, courier, service, cost_idr: costIdr, eta })),
    };
  },
  describe({ postal_code }, output) {
    const options = output?.options.map(({ service, cost_idr }) => `${service} ${formatRupiah(cost_idr)}`);
    return `Ongkir ke ${postal_code}${options ? `: ${options.join(", ")}` : ""}`;
  },
});
