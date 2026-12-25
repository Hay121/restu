import type { NextRequest } from "next/server";
import { z } from "zod";
import { retry } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";
import { requireMessageSlot } from "@/domain/demo/limits";
import { anonymousVisitorId } from "@/lib/http";

export const maxDuration = 300;

const schema = z.object({ id: z.uuid(), customerId: z.uuid() });

// "Coba lagi".
export const POST = (request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  ownerAction(
    request,
    schema,
    async (tenantId, { id }) => {
      await requireMessageSlot({ tenantId, visitorId: anonymousVisitorId(request) });
      await retry({ tenantId, conversationId: id });
      return [id];
    },
    params,
  );
