import { and, eq, isNull } from "drizzle-orm";
import { idempotencyKeys } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { ProviderError } from "../../integrations/errors.ts";

type Send<Answer> = () => Promise<Answer>;

// Untuk permintaan ke layanan luar yang tidak boleh dikerjakan dua kali. Kuncinya disimpan sebelum memanggil dan jawabannya
// sesudahnya, jadi permintaan yang sudah dijawab tidak dikirim lagi. Bila jawabannya hilang di tengah jalan, tidak ada yang
// tahu permintaannya sudah dikerjakan atau belum: yang berikutnya ditolak, dan orang yang harus memeriksanya.
// resend: cara mengirim ulang yang aman, bila layanannya mengenali kuncinya sendiri. Ulangan yang gagal tidak menghapus
// ingatan bahwa yang pertama belum pasti.
export async function once<Answer extends Record<string, unknown>>(tenantId: string, key: string, send: Send<Answer>, resend?: Send<Answer>): Promise<Answer> {
  const isIt = eq(idempotencyKeys.key, key);
  const save = async (answer: Answer) => {
    await withTenant(tenantId, (tx) => tx.update(idempotencyKeys).set({ result: answer }).where(isIt));
    return answer;
  };
  const claimed = await withTenant(tenantId, (tx) => tx.insert(idempotencyKeys).values({ tenantId, key }).onConflictDoNothing().returning());
  if (claimed.length === 0) {
    const [saved] = await withTenant(tenantId, (tx) => tx.select().from(idempotencyKeys).where(isIt));
    if (saved?.result) return saved.result as Answer;
    if (!resend) throw new ProviderError("kunci", "uncertain", "ALREADY_SENT");
    return save(await resend());
  }
  try {
    return await save(await send());
  } catch (error) {
    const isSurelyUndone = error instanceof ProviderError && error.kind !== "uncertain";
    if (isSurelyUndone) await withTenant(tenantId, (tx) => tx.delete(idempotencyKeys).where(isIt));
    throw error;
  }
}

export const refundKey = (paymentId: string) => `refund:${paymentId}`;

// Permintaannya pernah dikirim, tetapi jawabannya tidak pernah diterima.
export async function isUnanswered(tx: Tx, key: string): Promise<boolean> {
  return (await tx.$count(idempotencyKeys, and(eq(idempotencyKeys.key, key), isNull(idempotencyKeys.result)))) > 0;
}
