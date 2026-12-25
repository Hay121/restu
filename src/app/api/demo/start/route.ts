import { NextResponse, type NextRequest } from "next/server";
import { tourReason } from "@/agent/llm/status";
import { enterJudgeCode, JUDGE_STORE_ID } from "@/domain/demo/judge";
import { createSandbox, purgeExpiredSandboxes, storeExists } from "@/domain/demo/sandbox";
import { env } from "@/lib/env";
import { anonymousVisitorId, isSameOrigin, readBody } from "@/lib/http";
import { logError } from "@/lib/logger";
import { stagePath } from "@/lib/presentation";
import { returnSlot, takeSlot } from "@/lib/ratelimit";
import { createSessionToken, readSession, SESSION_COOKIE, sessionCookieOptions, type Session } from "@/lib/session";
import { addHours } from "@/lib/time";

const HOUR_SECONDS = 3_600;
const PURGE_PER_VISIT = 5;
const JUDGE_SESSION_HOURS = 24;
const MAX_FORM_BYTES = 1_000;

// Dua formulir memakai rute ini: tombol "Coba demo" yang tidak membawa isi, dan kolom Kode Juri.
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse("Asal permintaan ditolak.", { status: 403 });

  try {
    const form = await readBody(request, MAX_FORM_BYTES);
    if (form === null) return new NextResponse("Isian formulirnya terlalu panjang.", { status: 413 });
    const code = new URLSearchParams(form).get("kode");
    return code === null ? await enterSandbox(request) : await enterJudgeStore(request, code);
  } catch (error) {
    logError("toko demo gagal dibuat", {}, error);
    return goTo("/tertunda?alasan=gangguan");
  }
}

async function enterSandbox(request: NextRequest) {
  const session = await readSession(request);
  if (session && (await storeExists(session.tenantId))) return goTo(stagePath(request.nextUrl.searchParams));

  // Yang sudah tahu sebabnya menekan tombol yang sama dari halaman tayangan ulang, jadi tidak dialihkan lagi.
  const reason = request.nextUrl.searchParams.has("sebab") ? null : await tourReason();
  if (reason) return goTo(`/tur?sebab=${reason}`);

  const slot = {
    scope: `sandbox:${anonymousVisitorId(request)}`,
    limit: env().DEMO_SANDBOX_PER_IP_PER_HOUR,
    windowSeconds: HOUR_SECONDS,
    now: new Date(),
  };
  if (!(await takeSlot(slot))) return goTo("/tertunda?alasan=batas");

  // Pembersihan yang gagal tidak boleh menghalangi pengunjung baru.
  await purgeExpiredSandboxes(PURGE_PER_VISIT).catch((error) => logError("toko lama gagal dibersihkan", {}, error));

  const sandbox = await createSandbox().catch(async (error) => {
    await returnSlot(slot);
    throw error;
  });
  return openDemo(request, sandbox);
}

async function enterJudgeStore(request: NextRequest, code: string) {
  const refusal = await enterJudgeCode(code, anonymousVisitorId(request));
  if (refusal) return goTo(`/tertunda?alasan=${refusal}`);
  return openDemo(request, { tenantId: JUDGE_STORE_ID, expiresAt: addHours(new Date(), JUDGE_SESSION_HOURS) });
}

async function openDemo(request: NextRequest, session: Session & { expiresAt: Date }) {
  const response = goTo(stagePath(request.nextUrl.searchParams));
  response.cookies.set(SESSION_COOKIE, await createSessionToken(session), sessionCookieOptions(session.expiresAt));
  return response;
}

// 303: peramban membuka alamat tujuan dengan GET, jadi memuat ulang halaman tidak mengirim ulang formulir.
function goTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}
