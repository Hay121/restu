import { eq } from "drizzle-orm";
import { mandates, mandateVersions } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { BusinessError } from "../../domain/errors.ts";
import { ownerSettingsOf, parseMandate, type OwnerSettings } from "../policy/mandate.ts";
import { changesBetween } from "./changes.ts";

type Saved = typeof mandates.$inferSelect;

// Menyimpan Batas Kuasa sebagai versi baru. Hanya dipanggil rute yang sudah memeriksa sesi pemilik, tidak pernah oleh
// tool (INV-09). version: yang sedang dilihat pemilik, supaya perubahan dari layar lain tidak tertimpa.
export function saveMandate(tenantId: string, { version, settings }: { version: number; settings: OwnerSettings }): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const current = await lockMandate(tx);
    if (current.version !== version) {
      throw new BusinessError("OUTDATED", "Batas Kuasa ini sudah diubah dari layar lain. Muat ulang halamannya, lalu atur lagi.");
    }
    await saveNextVersion(tx, current, settings);
  });
}

// Dikunci sampai transaksinya selesai, jadi yang diperiksa pemanggilnya sama dengan yang nanti diganti.
export async function lockMandate(tx: Tx): Promise<Saved> {
  const [current] = await tx.select().from(mandates).for("update");
  if (!current) throw new Error("Toko ini belum punya Batas Kuasa.");
  return current;
}

// Satu-satunya jalan Batas Kuasa berubah: dari halamannya, dan dari usulan Naik Kepercayaan yang disetujui pemilik.
export async function saveNextVersion(tx: Tx, current: Saved, settings: OwnerSettings): Promise<void> {
  const { tenantId, version } = current;
  const before = parseMandate(current.settings);
  const changes = changesBetween(ownerSettingsOf(before), settings);
  if (changes.length === 0) throw new BusinessError("UNCHANGED", "Belum ada yang diubah.");

  const next = { version: version + 1, settings: { ...before, ...settings }, updatedBy: "owner" };
  await tx.update(mandates).set({ ...next, updatedAt: new Date() }).where(eq(mandates.tenantId, tenantId));
  await tx.insert(mandateVersions).values({ tenantId, ...next });
  await recordAudit(tx, {
    tenantId,
    actorType: "owner",
    action: "mandate.updated",
    entityType: "mandate",
    entityId: tenantId,
    summary: `Batas Kuasa versi ${next.version}. ${changes.join(". ")}.`,
    data: { before: ownerSettingsOf(before), after: settings },
  });
}
