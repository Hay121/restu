import type { NextRequest } from "next/server";
import { z } from "zod";
import { replyAsOwner } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

const schema = z.object({ id: z.uuid(), customerId: z.uuid(), text: z.string().trim().min(1).max(500), messagesSeen: z.int().min(0) });

// Balasan pemilik di percakapan yang sudah ia ambil alih.
export const POST = (request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  ownerAction(
    request,
    schema,
    async (tenantId, { id, text, messagesSeen }) => {
      await replyAsOwner({ tenantId, conversationId: id, text, messagesSeen });
      return [];
    },
    params,
  );
