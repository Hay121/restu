import type { NextRequest } from "next/server";
import { z } from "zod";
import { ownerRequest } from "@/app/api/owner-request";
import { readTenant, withTenant, type Tx } from "@/db/tenant";
import { addNote, listNotes, NOTE_LENGTH, removeNote } from "@/domain/notes/owner-notes";
import { env } from "@/lib/env";
import { refuse } from "@/lib/http";
import { readSession } from "@/lib/session";

const OFF = "Catatan Pemilik sedang dimatikan.";
const answer = async (tenantId: string) => Response.json({ notes: await readTenant(tenantId, listNotes) });

export async function GET(request: NextRequest) {
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  return env().FEATURE_TRUST ? answer(session.tenantId) : refuse(404, OFF);
}

// Satu-satunya jalan menulis dan menghapusnya, selain alasan penolakan yang disimpan pemilik di kartunya. Dijawab daftar terbaru.
export const POST = (request: NextRequest) =>
  ownerRequest(request, z.object({ text: z.string().trim().min(1).max(NOTE_LENGTH) }), (tenantId, { text }) =>
    change(tenantId, (tx) => addNote(tx, { tenantId, text, source: "written" })),
  );

export const DELETE = (request: NextRequest) =>
  ownerRequest(request, z.object({ id: z.uuid() }), (tenantId, { id }) => change(tenantId, (tx) => removeNote(tx, { tenantId, id })));

async function change(tenantId: string, act: (tx: Tx) => Promise<void>) {
  if (!env().FEATURE_TRUST) return refuse(404, OFF);
  await withTenant(tenantId, act);
  return answer(tenantId);
}
