import type { NextRequest } from "next/server";
import { z } from "zod";
import { takeOver } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

const schema = z.object({ id: z.uuid(), customerId: z.uuid() });

// Ambil Alih: agen berhenti di percakapan ini saja.
export const POST = (request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  ownerAction(
    request,
    schema,
    async (tenantId, { id }) => {
      await takeOver({ tenantId, conversationId: id });
      return [];
    },
    params,
    { isAlwaysAllowed: true },
  );
