import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../lib/env.ts";

// Alamat kuitansi untuk pelanggan, yang tidak punya sesi: id toko, id berkas, dan tanda tangan server. Alamatnya tidak bisa
// dikarang, jadi tidak perlu disimpan di basis data.
const TOKEN = /^[\w-]{64}$/;
const IDS_BYTES = 32;

export function receiptPath({ tenantId, id }: { tenantId: string; id: string }): string {
  const ids = Buffer.from(`${tenantId}${id}`.replaceAll("-", ""), "hex");
  return `/kuitansi/${Buffer.concat([ids, sign(ids)]).toString("base64url")}`;
}

// Baris penutup pesan yang membawa kuitansi.
export const receiptLine = (file: { tenantId: string; id: string }) => `Kuitansi: ${new URL(receiptPath(file), env().APP_URL).href}`;

// null bila alamatnya dikarang, terpotong, atau dibuat dengan rahasia lain.
export function readReceiptToken(token: string): { tenantId: string; fileId: string } | null {
  if (!TOKEN.test(token)) return null;
  const bytes = Buffer.from(token, "base64url");
  const ids = bytes.subarray(0, IDS_BYTES);
  if (!timingSafeEqual(sign(ids), bytes.subarray(IDS_BYTES))) return null;
  return { tenantId: uuidOf(ids.subarray(0, 16)), fileId: uuidOf(ids.subarray(16)) };
}

// Awalannya memisahkan tanda tangan ini dari kegunaan lain rahasia yang sama.
const sign = (ids: Buffer) => createHmac("sha256", env().SESSION_SECRET).update("kuitansi:").update(ids).digest().subarray(0, 16);

const uuidOf = (bytes: Buffer) => bytes.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
