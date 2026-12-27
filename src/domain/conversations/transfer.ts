import { and, eq } from "drizzle-orm";
import { conversations } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";

const TRANSFERS = {
  handed_over: { from: "agent", to: "human", actorType: "agent", summary: "Restu menyerahkan percakapan ke pemilik" },
  taken_over: { from: "agent", to: "human", actorType: "owner", summary: "Pemilik mengambil alih percakapan" },
  released: { from: "human", to: "agent", actorType: "owner", summary: "Pemilik mengembalikan percakapan ke Restu" },
} as const;

type Conversation = { tenantId: string; conversationId: string };

// Mengganti siapa yang melayani satu percakapan. false berarti memang sudah begitu, misalnya tombolnya ditekan dua kali.
export async function transferConversation(tx: Tx, { tenantId, conversationId }: Conversation, transfer: keyof typeof TRANSFERS, actorId?: string) {
  const { from, to, actorType, summary } = TRANSFERS[transfer];
  const changed = await tx
    .update(conversations)
    .set({ status: to })
    .where(and(eq(conversations.id, conversationId), eq(conversations.status, from)))
    .returning({ id: conversations.id });
  if (changed.length === 0) return false;
  await recordAudit(tx, {
    tenantId,
    actorType,
    actorId,
    action: `conversation.${transfer}`,
    entityType: "conversation",
    entityId: conversationId,
    summary,
  });
  return true;
}
