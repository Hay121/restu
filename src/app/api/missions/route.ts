import type { NextRequest } from "next/server";
import { z } from "zod";
import { startMission } from "@/agent/runtime/missions";
import { ownerAction } from "@/app/api/owner-action";
import { takeMissionSlot } from "@/domain/demo/limits";
import { BusinessError } from "@/domain/errors";
import { anonymousVisitorId } from "@/lib/http";

export const maxDuration = 300;

const schema = z.object({ customerId: z.uuid(), text: z.string().trim().min(5).max(300) });

// Perintah pemilik untuk seluruh toko. Agennya mulai bekerja sesudah jawabannya terkirim.
export const POST = (request: NextRequest) =>
  ownerAction(request, schema, async (tenantId, { text }) => {
    const tooMany = await takeMissionSlot({ tenantId, visitorId: anonymousVisitorId(request) });
    if (tooMany) throw new BusinessError("RATE_LIMITED", tooMany);
    await startMission(tenantId, text);
    return [null];
  });
