import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { webhookEvents } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

type Event = typeof webhookEvents.$inferSelect;
export type ProviderEvent = Pick<Event, "provider" | "eventId" | "kind" | "providerRef">;

// Kabar dari penyedia (webhook) yang sudah diperiksa pengirimnya. Penyedia mengulang kabar yang sama sampai dijawab. Yang
// kembar tidak disimpan dua kali (PRD §6.9), hanya mendapat jatah percobaan baru.
export async function saveEvent(tx: Tx, tenantId: string, event: ProviderEvent) {
  await tx
    .insert(webhookEvents)
    .values({ tenantId, ...event })
    .onConflictDoUpdate({ target: [webhookEvents.provider, webhookEvents.eventId], set: { attempts: 0 } });
}

// Dari yang paling lama. Kapan boleh dicoba lagi, dan kapan berhenti, diatur fungsi yang juga dipakai penyapu
// (migrasi 0012): jaraknya makin jauh, sampai kira-kira 34 jam.
export const listOpenEvents = (tx: Tx) =>
  tx
    .select()
    .from(webhookEvents)
    .where(and(isNull(webhookEvents.processedAt), sql`internal.is_event_due(${webhookEvents.attempts}, ${webhookEvents.createdAt})`))
    .orderBy(asc(webhookEvents.createdAt));

export const countAttempt = (tx: Tx, id: string) =>
  tx.update(webhookEvents).set({ attempts: sql`${webhookEvents.attempts} + 1` }).where(eq(webhookEvents.id, id));

export const closeEvent = (tx: Tx, id: string) => tx.update(webhookEvents).set({ processedAt: sql`now()` }).where(eq(webhookEvents.id, id));
