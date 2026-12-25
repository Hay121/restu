import type { NextRequest } from "next/server";
import { z } from "zod";
import { decideApproval } from "@/agent/approvals/decide";
import { bulkMessage, MAX_MESSAGES } from "@/agent/tools/send-bulk-messages";
import { ownerAction } from "@/app/api/owner-action";
import { NOTE_LENGTH } from "@/domain/notes/owner-notes";

export const maxDuration = 300;

const schema = z.object({
  id: z.uuid(),
  customerId: z.uuid(),
  decision: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("approve"),
      value: z.union([z.number(), z.string().max(500), z.array(bulkMessage).max(MAX_MESSAGES)]).optional(),
      messagesSeen: z.number().int().min(0),
    }),
    z
      .object({ kind: z.literal("reject"), note: z.string().trim().max(NOTE_LENGTH).optional(), saveAsNote: z.boolean().optional() })
      .refine(({ note, saveAsNote }) => note || !saveAsNote),
  ]),
});

// Keputusan pemilik atas satu Kartu Restu.
export const POST = (request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  ownerAction(
    request,
    schema,
    async (tenantId, { id, decision }) => {
      const decided = await decideApproval({ tenantId, approvalId: id }, decision);
      return "isProposal" in decided ? [] : [decided.conversationId]; // Usulan Naik Kepercayaan tidak ditunggu agen.
    },
    params,
  );
