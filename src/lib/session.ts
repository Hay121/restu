import { jwtVerify, SignJWT } from "jose";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { env } from "./env.ts";

export const SESSION_COOKIE = "restu_session";

const sessionSchema = z.object({ tenantId: z.uuid() });
export type Session = z.output<typeof sessionSchema>;

const signingKey = () => new TextEncoder().encode(env().SESSION_SECRET);

// Isi sesi hanya id toko. Tanda tangannya membuat id itu tidak bisa diganti di peramban.
export function createSessionToken({ tenantId, expiresAt }: Session & { expiresAt: Date }): Promise<string> {
  return new SignJWT({ tenantId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(signingKey());
}

// null berarti belum punya sesi, atau sesinya diubah, kedaluwarsa, atau tidak dikenal.
export async function readSessionToken(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"], requiredClaims: ["exp"] });
    return sessionSchema.parse(payload);
  } catch {
    return null;
  }
}

// Untuk rute API. Halaman membacanya lewat cookies() milik Next.js.
export const readSession = (request: NextRequest) => readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);

export function sessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: env().APP_URL.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  } as const;
}
