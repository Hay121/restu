import { eq } from "drizzle-orm";
import { idempotencyKeys } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { ProviderError } from "../../integrations/errors.ts";

// Untuk layanan luar yang tidak mengenali permintaan kembar. Kuncinya disimpan sebelum memanggil dan jawabannya sesudahnya,
// jadi permintaan yang sama tidak pernah dikirim dua kali. Bila jawabannya hilang di tengah jalan, tidak ada yang tahu
// permintaannya sudah dikerjakan atau belum: yang berikutnya ditolak, dan orang yang harus memeriksanya.
export async function once<Answer extends Record<string, unknown>>(tenantId: string, key: string, send: () => Promise<Answer>): Promise<Answer> {
  const isIt = eq(idempotencyKeys.key, key);
  const claimed = await withTenant(tenantId, (tx) => tx.insert(idempotencyKeys).values({ tenantId, key }).onConflictDoNothing().returning());
  if (claimed.length === 0) {
    const [saved] = await withTenant(tenantId, (tx) => tx.select().from(idempotencyKeys).where(isIt));
    if (saved?.result) return saved.result as Answer;
    throw new ProviderError("kunci", "uncertain", "ALREADY_SENT");
  }
  try {
    const answer = await send();
    await withTenant(tenantId, (tx) => tx.update(idempotencyKeys).set({ result: answer }).where(isIt));
    return answer;
  } catch (error) {
    const isSurelyUndone = error instanceof ProviderError && error.kind !== "uncertain";
    if (isSurelyUndone) await withTenant(tenantId, (tx) => tx.delete(idempotencyKeys).where(isIt));
    throw error;
  }
}
