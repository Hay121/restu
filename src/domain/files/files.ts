import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { files, type FileMeta, type TransferProof } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

export const MAX_FILE_BYTES = 2_097_152; // PRD §6.9. Basis datanya menolak yang lebih besar.

export type Picture = Pick<typeof files.$inferInsert, "kind" | "name" | "mime" | "content" | "meta">;

// Menyimpan gambar yang dikirim di satu percakapan. Hasilnya alamat gambarnya, yang hanya terbuka untuk pemegang sesi
// tokonya (src/app/api/files/[id]/route.ts).
export async function savePicture(tx: Tx, picture: Picture & { tenantId: string; conversationId: string }): Promise<string> {
  const [saved] = await tx.insert(files).values(picture).returning({ id: files.id });
  if (!saved) throw new Error("Gambarnya tidak tersimpan.");
  return pictureUrl(saved);
}

export const pictureUrl = ({ id }: { id: string }) => `/api/files/${id}`;

export async function readFile(tx: Tx, id: string) {
  const [file] = await tx.select().from(files).where(eq(files.id, id));
  return file ?? null;
}

export type MadeFile = Awaited<ReturnType<typeof listMadeFiles>>[number];

// Berkas yang dibuat agen, menurut pekerjaannya. Yang diunggah pemilik dan gambar pelanggan tidak punya pekerjaan.
export const listMadeFiles = (tx: Tx, runIds: string[]) =>
  tx.select({ id: files.id, runId: files.runId, kind: files.kind, name: files.name }).from(files).where(inArray(files.runId, runIds)).orderBy(asc(files.createdAt));

// Bukti transfer terakhir yang dikirim di satu percakapan.
export async function findLatestProof(tx: Tx, conversationId: string) {
  const isFromChat = and(eq(files.conversationId, conversationId), eq(files.kind, "transfer_proof"));
  const [file] = await tx.select().from(files).where(isFromChat).orderBy(desc(files.createdAt)).limit(1);
  return file ?? null;
}

// Yang terbaca di gambarnya disimpan, supaya jatah AI tidak terpakai dua kali untuk gambar yang sama.
export async function saveReading(tx: Tx, { id, meta }: { id: string; meta: FileMeta }, reading: TransferProof) {
  await tx.update(files).set({ meta: { ...meta, reading } }).where(eq(files.id, id));
}
