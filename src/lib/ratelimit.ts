import { and, eq, lt, sql } from "drizzle-orm";
import { usageCounters } from "../db/schema.ts";
import { withoutTenant } from "../db/tenant.ts";
import { addHours } from "./time.ts";

type Slot = { scope: string; windowSeconds: number; now: Date };

// Mengambil satu slot. Memeriksa dan menambah hitungan terjadi dalam satu perintah basis data,
// jadi permintaan yang datang bersamaan tidak bisa sama-sama lolos di slot terakhir.
export async function takeSlot(slot: Slot & { limit: number }): Promise<boolean> {
  if (slot.limit < 1) return false; // Baris pertama tidak melewati setWhere, jadi batas nol harus ditolak di sini.
  const taken = await withoutTenant((tx) =>
    tx
      .insert(usageCounters)
      .values({ scope: slot.scope, windowStart: windowStartOf(slot), count: 1 })
      .onConflictDoUpdate({
        target: [usageCounters.scope, usageCounters.windowStart],
        set: { count: sql`${usageCounters.count} + 1` },
        setWhere: lt(usageCounters.count, slot.limit),
      })
      .returning({ count: usageCounters.count }),
  );
  return taken.length > 0;
}

// Dipakai bila pekerjaannya gagal, supaya gangguan di sisi kita tidak memotong jatah pengunjung.
export async function returnSlot(slot: Slot) {
  await withoutTenant((tx) =>
    tx
      .update(usageCounters)
      .set({ count: sql`${usageCounters.count} - 1` })
      .where(and(eq(usageCounters.scope, slot.scope), eq(usageCounters.windowStart, windowStartOf(slot)))),
  );
}

// Dipakai bila layanan luarnya sendiri bilang jatahnya habis, padahal menurut hitungan kita masih ada.
export async function fillSlots({ limit, ...slot }: Slot & { limit: number }) {
  await withoutTenant((tx) =>
    tx
      .update(usageCounters)
      .set({ count: sql`greatest(${usageCounters.count}, ${limit})` })
      .where(and(eq(usageCounters.scope, slot.scope), eq(usageCounters.windowStart, windowStartOf(slot)))),
  );
}

const KEPT_HOURS = 48; // Jendela terpanjang satu hari.
export async function deleteOldCounters(now: Date) {
  await withoutTenant((tx) => tx.delete(usageCounters).where(lt(usageCounters.windowStart, addHours(now, -KEPT_HOURS))));
}

function windowStartOf({ now, windowSeconds }: Slot): Date {
  const windowMs = windowSeconds * 1_000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}
