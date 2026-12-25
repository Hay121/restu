import type { NextRequest } from "next/server";
import { z } from "zod";
import { blockCustomer } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

const schema = z.object({ customerId: z.uuid() });

// Blokir: agen berhenti melayani satu pelanggan.
export const POST = (request: NextRequest) =>
  ownerAction(request, schema, async (tenantId, { customerId }) => {
    await blockCustomer(tenantId, customerId);
    return [];
  });
