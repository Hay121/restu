import { tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

export type StoreProfile = NonNullable<Awaited<ReturnType<typeof readProfile>>>;

// Yang dibaca agen dan kurir tentang toko ini. null bila tokonya sudah terhapus.
export async function readProfile(tx: Tx) {
  const { name, ownerName, phone, originAddress, originPostalCode, orderPrefix } = tenants;
  const [profile] = await tx.select({ name, ownerName, phone, originAddress, originPostalCode, orderPrefix }).from(tenants);
  return profile ?? null;
}
