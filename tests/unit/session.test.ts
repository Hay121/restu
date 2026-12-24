import { randomUUID } from "node:crypto";
import { SignJWT, UnsecuredJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createSessionToken, readSessionToken, sessionCookieOptions } from "@/lib/session";

const tenantId = randomUUID();
const inOneHour = () => new Date(Date.now() + 3_600_000);
const key = (secret: string) => new TextEncoder().encode(secret);

describe("sesi", () => {
  it("bisa dibaca kembali selama belum kedaluwarsa", async () => {
    const token = await createSessionToken({ tenantId, expiresAt: inOneHour() });
    expect(await readSessionToken(token)).toEqual({ tenantId });
  });

  it("ditolak bila id tokonya diganti", async () => {
    const token = await createSessionToken({ tenantId, expiresAt: inOneHour() });
    const [header, payload, signature] = token.split(".");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, tenantId: randomUUID() })).toString("base64url");
    expect(await readSessionToken([header, forged, signature].join("."))).toBeNull();
  });

  it("ditolak setelah kedaluwarsa", async () => {
    const token = await createSessionToken({ tenantId, expiresAt: new Date(Date.now() - 1_000) });
    expect(await readSessionToken(token)).toBeNull();
  });

  it("ditolak bila ditandatangani dengan rahasia lain", async () => {
    const token = await new SignJWT({ tenantId })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(inOneHour())
      .sign(key("rahasia-milik-orang-lain-32-byte!"));
    expect(await readSessionToken(token)).toBeNull();
  });

  it("ditolak bila tidak bertanda tangan", async () => {
    const token = new UnsecuredJWT({ tenantId }).setExpirationTime(inOneHour()).encode();
    expect(await readSessionToken(token)).toBeNull();
  });

  it("ditolak bila tanda tangannya sah tetapi isinya bukan sesi", async () => {
    const token = await new SignJWT({ tenantId: "bukan-uuid" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(inOneHour())
      .sign(key(process.env.SESSION_SECRET ?? ""));
    expect(await readSessionToken(token)).toBeNull();
  });

  it.each([undefined, "", "bukan-jwt", "a.b.c"])("ditolak untuk isi %j", async (token) => {
    expect(await readSessionToken(token)).toBeNull();
  });
});

it("cookie-nya tidak terbaca JavaScript dan hanya dikirim lewat https", () => {
  const expiresAt = inOneHour();
  expect(sessionCookieOptions(expiresAt)).toEqual({
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
});
