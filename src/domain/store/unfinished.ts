import { sql } from "drizzle-orm";
import { withoutTenant } from "../../db/tenant.ts";

// Id toko yang mungkin punya pekerjaan tertinggal, dalam urutan acak.
export async function listUnfinishedStores(max: number): Promise<string[]> {
  const rows = await withoutTenant((tx) => tx.execute<{ tenant_id: string }>(sql`select tenant_id from internal.unfinished_stores(${max})`));
  return rows.map(({ tenant_id: tenantId }) => tenantId);
}
