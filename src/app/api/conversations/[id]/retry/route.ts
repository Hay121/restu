import type { NextRequest } from "next/server";
import { z } from "zod";
import { retry } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";
import { takeMessageSlot } from "@/domain/demo/limits";
import { BusinessError } from "@/domain/errors";
import { anonymousVisitorId } from "@/lib/http";

export const maxDuration = 300;

const schema = z.object({ id: z.uuid(), customerId: z.uuid() });

// "Coba lagi". Memakan jatah AI sebanyak satu pesan baru, jadi jatah pesannya ikut terpakai.
export const POST = (request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  ownerAction(
    request,
    schema,
    async (tenantId, { id }) => {
      const tooMany = await takeMessageSlot({ tenantId, visitorId: anonymousVisitorId(request) });
      if (tooMany) throw new BusinessError("RATE_LIMITED", tooMany);
      await retry({ tenantId, conversationId: id });
      return [id];
    },
    params,
  );
