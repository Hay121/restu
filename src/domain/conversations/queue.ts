import { and, asc, eq, gte, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { agentRuns, messages } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

// Perjalanan satu pesan pelanggan: antre (run_id kosong), diambil sebuah run, lalu terjawab (answered_at terisi) oleh
// agen atau pemilik. Run yang dihentikan pemilik mengembalikan pesannya ke antrean. Run yang gagal tidak, supaya tidak
// gagal berulang-ulang; pesannya ikut terbaca begitu pelanggan menulis lagi atau pemilik menekan "Coba lagi".

const MAX_ATTEMPTS = 3;
const isUnanswered = and(eq(messages.sender, "customer"), isNull(messages.answeredAt));

// Pesan yang boleh diambil agen dengan sendirinya. Yang sudah tiga kali diambil menunggu keputusan pemilik.
export const isQueued = ({ runId, attempts }: { runId: string | null; attempts: number }) => runId === null && attempts < MAX_ATTEMPTS;

// Yang belum terjawab, dari yang paling lama. Tanpa conversationId berarti di seluruh toko.
export function listUnansweredMessages(tx: Tx, conversationId?: string) {
  return tx
    .select({
      id: messages.id,
      conversationId: messages.conversationId,
      body: messages.body,
      picture: messages.mediaPath,
      runId: messages.runId,
      attempts: messages.attempts,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(and(isUnanswered, conversationId ? eq(messages.conversationId, conversationId) : undefined))
    .orderBy(asc(messages.createdAt), asc(messages.id));
}

export const listUnclaimedMessages = async (tx: Tx, conversationId: string) =>
  (await listUnansweredMessages(tx, conversationId)).filter(({ runId }) => runId === null);

// Satu pesan dipegang paling banyak satu run yang masih berjalan.
const isFree = (tx: Tx) => {
  const active = tx.select({ id: agentRuns.id }).from(agentRuns).where(inArray(agentRuns.status, ["queued", "running", "waiting_approval"]));
  return or(isNull(messages.runId), notInArray(messages.runId, active));
};

export async function claimMessages(tx: Tx, runId: string, claimed: { id: string }[]) {
  await tx
    .update(messages)
    .set({ runId, attempts: sql`${messages.attempts} + 1` })
    .where(and(inArray(messages.id, claimed.map(({ id }) => id)), isFree(tx)));
}

// Semua pesan yang dipegang run ini sudah dibaca model sebelum ia menulis balasannya.
export async function answerMessages(tx: Tx, runId: string) {
  await tx.update(messages).set({ answeredAt: sql`clock_timestamp()` }).where(and(isUnanswered, eq(messages.runId, runId)));
}

// Balasan seperti "kucek dulu ya" atau "kutanyakan dulu ya" belum menjawab apa-apa. since: kapan pertanyaan yang belum
// tuntas mulai dibaca agen, jadi pertanyaan yang sudah tuntas sebelum itu tidak ikut dibuka lagi.
export async function reopenMessages(tx: Tx, runId: string, since: Date) {
  const isPremature = and(eq(messages.sender, "customer"), eq(messages.runId, runId), gte(messages.answeredAt, since));
  await tx.update(messages).set({ answeredAt: null }).where(isPremature);
}

// Mengembalikan yang belum terjawab ke antrean. isFreshStart: hitungan percobaannya juga dimulai lagi.
export async function requeueMessages(tx: Tx, conversationId: string, { isFreshStart = false } = {}) {
  await tx
    .update(messages)
    .set({ runId: null, ...(isFreshStart && { attempts: 0 }) })
    .where(and(isUnanswered, eq(messages.conversationId, conversationId), isFree(tx)));
}
