import { and, desc, eq, gt } from "drizzle-orm";
import { shippingQuotes } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { isUuid } from "../../lib/ids.ts";
import { addHours } from "../../lib/time.ts";
import type { Product } from "../catalog/find.ts";
import { BusinessError } from "../errors.ts";
import { allowsPostalCode, allowsService, describeConstraints } from "./constraints.ts";

const QUOTE_TTL_HOURS = 24;

export type Line = { product: Product; qty: number };
type Rate = { courier: string; service: string; costIdr: number; eta: string };
type Trip = { provider: "biteship" | "mock"; originPostal: string; destPostal: string; weightGram: number };

export function measureParcel(lines: Line[]) {
  return {
    weightGram: lines.reduce((sum, { product, qty }) => sum + product.weightGram * qty, 0),
    valueIdr: lines.reduce((sum, { product, qty }) => sum + product.priceIdr * qty, 0),
  };
}

// Menolak tujuan yang tidak boleh dikirimi salah satu barangnya, misalnya cold brew ke luar Bogor.
export function requireDeliverable(lines: Line[], destPostal: string, service?: string) {
  const blocked = lines.find(
    ({ product }) => !allowsPostalCode(product, destPostal) || (service && !allowsService(product, service)),
  );
  if (blocked) throw new BusinessError("NOT_DELIVERABLE", describeConstraints(blocked.product));
}

// Tarif yang masih berlaku untuk paket yang persis sama, supaya penyedianya tidak ditanya berulang-ulang.
export function findQuotes(tx: Tx, { provider, originPostal, destPostal, weightGram }: Trip, now: Date) {
  const { courier, service, expiresAt, createdAt } = shippingQuotes;
  const isSameTrip = and(
    eq(shippingQuotes.provider, provider),
    eq(shippingQuotes.originPostal, originPostal),
    eq(shippingQuotes.destPostal, destPostal),
    eq(shippingQuotes.weightGram, weightGram),
  );
  return tx
    .selectDistinctOn([courier, service])
    .from(shippingQuotes)
    .where(and(isSameTrip, gt(expiresAt, now)))
    .orderBy(courier, service, desc(createdAt));
}

export async function saveQuotes(tx: Tx, request: Trip & { tenantId: string }, rates: Rate[], now: Date) {
  if (rates.length === 0) return [];
  return tx
    .insert(shippingQuotes)
    .values(rates.map((rate) => ({ ...request, ...rate, expiresAt: addHours(now, QUOTE_TTL_HOURS) })))
    .returning();
}

// INV-01: ongkir pesanan selalu diambil dari kutipan yang tersimpan, untuk tujuan dan berat yang sama persis.
export async function requireQuote(tx: Tx, quoteId: string, parcel: { destPostal: string; weightGram: number }, now: Date) {
  const [quote] = isUuid(quoteId) ? await tx.select().from(shippingQuotes).where(eq(shippingQuotes.id, quoteId)) : [];
  if (!quote) throw new BusinessError("UNKNOWN_QUOTE", "Kutipan ongkir tidak dikenal. Panggil check_shipping_rates.");
  if (quote.expiresAt <= now) {
    throw new BusinessError("QUOTE_EXPIRED", "Kutipan ongkir sudah kedaluwarsa. Panggil check_shipping_rates lagi.");
  }
  if (quote.destPostal !== parcel.destPostal || quote.weightGram !== parcel.weightGram) {
    throw new BusinessError(
      "QUOTE_MISMATCH",
      "Kutipan ongkir itu untuk isi paket atau tujuan yang berbeda. Panggil check_shipping_rates dengan isi pesanan yang sekarang.",
    );
  }
  return quote;
}
