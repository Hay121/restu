import type { NextRequest } from "next/server";
import { z } from "zod";
import { saveMandate } from "@/agent/mandate/save";
import { readMandate } from "@/agent/mandate/view";
import { ownerSettingsSchema } from "@/agent/policy/mandate";
import { ownerRequest } from "@/app/api/owner-request";
import { withTenant } from "@/db/tenant";

const schema = z.object({ version: z.number().int(), settings: ownerSettingsSchema });

// Menyimpan Batas Kuasa sebagai versi baru. Berlaku mulai keputusan berikutnya, juga di run yang sedang berjalan.
export const PUT = (request: NextRequest) =>
  ownerRequest(request, schema, async (tenantId, input) => {
    await saveMandate(tenantId, input);
    return Response.json(await withTenant(tenantId, readMandate));
  });
