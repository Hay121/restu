import { NextResponse, type NextRequest } from "next/server";
import { createSandbox, purgeExpiredSandboxes, storeExists } from "@/domain/demo/sandbox";
import { env } from "@/lib/env";
import { anonymousVisitorId, isSameOrigin } from "@/lib/http";
import { returnSlot, takeSlot } from "@/lib/ratelimit";
import { createSessionToken, readSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

const HOUR_SECONDS = 3_600;
const PURGE_PER_VISIT = 5;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse("Asal permintaan ditolak.", { status: 403 });

  try {
    const session = await readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
    if (session && (await storeExists(session.tenantId))) return goTo("/demo");

    const slot = {
      scope: `sandbox:${anonymousVisitorId(request)}`,
      limit: env().DEMO_SANDBOX_PER_IP_PER_HOUR,
      windowSeconds: HOUR_SECONDS,
      now: new Date(),
    };
    if (!(await takeSlot(slot))) return goTo("/tertunda?alasan=batas");

    // Pembersihan yang gagal tidak boleh menghalangi pengunjung baru.
    await purgeExpiredSandboxes(PURGE_PER_VISIT).catch((error) => console.error("[sandbox] gagal membersihkan", error));

    const sandbox = await createSandbox().catch(async (error) => {
      await returnSlot(slot);
      throw error;
    });
    const response = goTo("/demo");
    response.cookies.set(SESSION_COOKIE, await createSessionToken(sandbox), sessionCookieOptions(sandbox.expiresAt));
    return response;
  } catch (error) {
    console.error("[sandbox] gagal dibuat", error);
    return goTo("/tertunda?alasan=gangguan");
  }
}

// 303: peramban membuka alamat tujuan dengan GET, jadi memuat ulang halaman tidak mengirim ulang formulir.
function goTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}
