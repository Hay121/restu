import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { webhookEvents } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

type Event = typeof webhookEvents.$inferSelect;
export type ProviderEvent = Pick<Event, "provider" | "eventId" | "kind" | "providerRef">;

const MAX_ATTEMPTS = 10;

// Kabar dari penyedia (webhook) yang sudah diperiksa pengirimnya. Penyedia mengulang kabar yang sama sampai dijawab, jadi
// yang sudah pernah disimpan dilewati (PRD §6.9).
export async function saveEvent(tx: Tx, tenantId: string, event: ProviderEvent) {
  await tx.insert(webhookEvents).values({ tenantId, ...event }).onConflictDoNothing();
}

// Dari yang paling lama. Yang terus gagal akhirnya dibiarkan, supaya tidak dicoba selamanya.
export const listOpenEvents = (tx: Tx) =>
  tx
    .select()
    .from(webhookEvents)
    .where(and(isNull(webhookEvents.processedAt), lt(webhookEvents.attempts, MAX_ATTEMPTS)))
    .orderBy(asc(webhookEvents.createdAt));

export const countAttempt = (tx: Tx, id: string) =>
  tx.update(webhookEvents).set({ attempts: sql`${webhookEvents.attempts} + 1` }).where(eq(webhookEvents.id, id));

export const closeEvent = (tx: Tx, id: string) => tx.update(webhookEvents).set({ processedAt: sql`now()` }).where(eq(webhookEvents.id, id));
