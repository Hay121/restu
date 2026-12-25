import type { NextRequest } from "next/server";
import { z } from "zod";
import { ownerRequest } from "@/app/api/owner-request";
import { CODE_MINUTES, createLinkCode } from "@/domain/telegram/link";
import { env } from "@/lib/env";
import { refuse } from "@/lib/http";

// Kode sekali pakai untuk membuka botnya dari akun pemilik. Kodenya hanya ada di jawaban ini, karena yang disimpan sidiknya.
export const POST = (request: NextRequest) =>
  ownerRequest(request, z.object({}), async (tenantId) => {
    const { FEATURE_TELEGRAM, TELEGRAM_BOT_USERNAME } = env();
    if (!FEATURE_TELEGRAM) return refuse(404, "Telegram belum disiapkan di sini.");
    return Response.json({ bot: TELEGRAM_BOT_USERNAME, code: await createLinkCode(tenantId), minutes: CODE_MINUTES });
  });
