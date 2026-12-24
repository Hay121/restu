import type { NextRequest } from "next/server";
import { z } from "zod";
import { release } from "@/agent/runtime/control";
import { ownerAction } from "@/app/api/owner-action";

export const maxDuration = 300;

const schema = z.object({ id: z.uuid(), customerId: z.uuid() });

// Mengembalikan percakapan ke agen, bersama pesan yang belum sempat dibalas.
export const POST = (request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  ownerAction(
    request,
    schema,
    async (tenantId, { id }) => {
      await release({ tenantId, conversationId: id });
      return [id];
    },
    params,
  );
