import { and, desc, eq } from "drizzle-orm";
import { ownerNotes, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { BusinessError } from "../errors.ts";

export const MAX_NOTES = 20;
export const NOTE_LENGTH = 200;

export type OwnerNote = Awaited<ReturnType<typeof listNotes>>[number];
type NewNote = Pick<typeof ownerNotes.$inferInsert, "tenantId" | "text" | "source">;

// Catatan Pemilik yang masih berlaku, terbaru di atas.
export const listNotes = (tx: Tx) =>
  tx
    .select({ id: ownerNotes.id, text: ownerNotes.text, source: ownerNotes.source })
    .from(ownerNotes)
    .where(eq(ownerNotes.isActive, true))
    .orderBy(desc(ownerNotes.createdAt));

// Hanya dipanggil rute yang sudah memeriksa sesi pemiliknya, tidak pernah oleh tool (INV-09).
export async function addNote(tx: Tx, { tenantId, source, ...note }: NewNote): Promise<void> {
  const text = note.text.replace(/\s+/g, " ").trim(); // Satu baris, jadi tidak bisa membuka bagian baru di instruksi model.
  // Tokonya dikunci, supaya dua catatan yang datang bersamaan tidak melewati jatahnya.
  await tx.select({ id: tenants.id }).from(tenants).for("no key update");
  const notes = await listNotes(tx);
  if (notes.some((old) => old.text === text)) return;
  if (notes.length >= MAX_NOTES) {
    const wayOut = source === "rejection" ? ", atau tolak tanpa menyimpan alasannya" : "";
    throw new BusinessError("NOTES_FULL", `Catatan Pemilik sudah penuh, ${MAX_NOTES} catatan. Hapus satu dulu di halaman Batas Kuasa${wayOut}.`);
  }
  const [saved] = await tx.insert(ownerNotes).values({ tenantId, text, source, createdBy: "owner" }).returning({ id: ownerNotes.id });
  await recordAudit(tx, {
    tenantId,
    actorType: "owner",
    action: "note.added",
    entityType: "owner_note",
    entityId: saved?.id ?? "",
    summary: `Catatan Pemilik ditambah: ${text}`,
    data: { source },
  });
}

export async function removeNote(tx: Tx, { tenantId, id }: { tenantId: string; id: string }): Promise<void> {
  const isCurrent = and(eq(ownerNotes.id, id), eq(ownerNotes.isActive, true));
  const [removed] = await tx.update(ownerNotes).set({ isActive: false }).where(isCurrent).returning({ text: ownerNotes.text });
  if (!removed) throw new BusinessError("ALREADY_REMOVED", "Catatan ini sudah dihapus. Muat ulang halamannya.");
  await recordAudit(tx, {
    tenantId,
    actorType: "owner",
    action: "note.removed",
    entityType: "owner_note",
    entityId: id,
    summary: `Catatan Pemilik dihapus: ${removed.text}`,
  });
}
