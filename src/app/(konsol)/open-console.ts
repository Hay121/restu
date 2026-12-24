import { cookies } from "next/headers";
import { cache } from "react";
import { z } from "zod";
import { readShell } from "@/agent/console/shell";
import { readTenant, type Tx } from "@/db/tenant";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";

// Toko pada sesi ini dan kerangka konsolnya. null bila sesinya habis atau tokonya sudah terhapus.
// cache(): selama satu permintaan, layout dan halamannya memakai satu pembacaan yang sama.
export const openConsole = cache(async () => {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const shell = session && (await readTenant(session.tenantId, (tx) => readShell(tx)));
  return shell && { tenantId: session.tenantId, shell };
});

// Isi satu halaman konsol. Selalu dibaca sesudah kerangkanya, jadi tidak pernah lebih lama daripada penanda yang dipegang
// peramban: perubahan yang belum terbawa ke halaman pasti terlihat sebagai penanda yang berbeda.
export async function readPage<T>(read: (tx: Tx) => Promise<T>) {
  const opened = await openConsole();
  return opened && { ...opened.shell, content: await readTenant(opened.tenantId, read) };
}

// Id di alamat bisa berisi apa saja. Yang bukan UUID ditolak Postgres sebagai galat, bukan dijawab "tidak ada".
export const isId = (text: string) => z.uuid().safeParse(text).success;
