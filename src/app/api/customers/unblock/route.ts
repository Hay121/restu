import type { NextRequest } from "next/server";
import { z } from "zod";
import { unblockCustomer } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

export const maxDuration = 300;

const schema = z.object({ customerId: z.uuid() });

// Membuka blokir. Pesan yang masuk selama diblokir langsung dikerjakan.
export const POST = (request: NextRequest) => ownerAction(request, schema, (tenantId, { customerId }) => unblockCustomer(tenantId, customerId));
