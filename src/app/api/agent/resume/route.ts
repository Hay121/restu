import type { NextRequest } from "next/server";
import { z } from "zod";
import { resumeAgent } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

export const maxDuration = 300;

const schema = z.object({ customerId: z.uuid() });

// Menyalakan agen lagi. Pesan yang menunggu selama dijeda langsung dikerjakan.
export const POST = (request: NextRequest) => ownerAction(request, schema, resumeAgent);
