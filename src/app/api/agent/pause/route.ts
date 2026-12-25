import type { NextRequest } from "next/server";
import { z } from "zod";
import { pauseAgent } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

const schema = z.object({ customerId: z.uuid() });

// Jeda: agen berhenti di seluruh toko.
export const POST = (request: NextRequest) =>
  ownerAction(
    request,
    schema,
    async (tenantId) => {
      await pauseAgent(tenantId);
      return [];
    },
    null,
    { isAlwaysAllowed: true },
  );
