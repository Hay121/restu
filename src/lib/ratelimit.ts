import { lt, sql } from "drizzle-orm";
import { usageCounters } from "../db/schema.ts";
import { withoutTenant } from "../db/tenant.ts";

type Limit = { scope: string; limit: number; windowSeconds: number; now?: Date };

// Mengambil satu slot. Memeriksa dan menambah hitungan terjadi dalam satu perintah basis data,
// jadi permintaan yang datang bersamaan tidak bisa sama-sama lolos di slot terakhir.
export async function takeSlot({ scope, limit, windowSeconds, now = new Date() }: Limit): Promise<boolean> {
  const windowMs = windowSeconds * 1_000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);

  const taken = await withoutTenant((tx) =>
    tx
      .insert(usageCounters)
      .values({ scope, windowStart, count: 1 })
      .onConflictDoUpdate({
        target: [usageCounters.scope, usageCounters.windowStart],
        set: { count: sql`${usageCounters.count} + 1` },
        setWhere: lt(usageCounters.count, limit),
      })
      .returning({ count: usageCounters.count }),
  );
  return taken.length > 0;
}
