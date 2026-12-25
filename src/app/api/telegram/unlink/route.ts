import type { NextRequest } from "next/server";
import { z } from "zod";
import { ownerRequest } from "@/app/api/owner-request";
import { unlinkAccount } from "@/domain/telegram/link";

// Melepas akun pemilik. Tombol di pesan yang sudah terkirim ikut tidak berlaku lagi.
export const POST = (request: NextRequest) =>
  ownerRequest(request, z.object({}), async (tenantId) => {
    await unlinkAccount(tenantId);
    return Response.json({ ok: true });
  });
