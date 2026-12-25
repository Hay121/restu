import { randomUUID } from "node:crypto";
import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import { tenants } from "../../db/schema.ts";
import { seedDemoStore, type SeedOptions } from "../../db/seed/index.ts";
import { withoutTenant, withTenant, type Tx } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import { addHours } from "../../lib/time.ts";
import { recordAudit } from "../audit/record.ts";

export async function createSandbox() {
  const tenantId = randomUUID();
  const expiresAt = addHours(new Date(), env().DEMO_SANDBOX_TTL_HOURS);
  const slug = await withTenant(tenantId, (tx) => fillDemoStore(tx, { tenantId, kind: "sandbox", expiresAt }, "created"));
  return { tenantId, slug, expiresAt };
}

const EVENT = {
  created: { actorType: "system", action: "sandbox.created", verb: "dibuat" },
  judgeCreated: { actorType: "system", action: "judge.created", verb: "dibuat untuk juri" },
  reset: { actorType: "owner", action: "demo.reset", verb: "dikembalikan ke isi awal" },
  refreshed: { actorType: "system", action: "demo.reset", verb: "diisi ulang karena isinya sudah lama" },
} as const;

// Isi awal toko beserta catatan auditnya, di transaksi pemanggilnya.
export async function fillDemoStore(tx: Tx, store: Pick<SeedOptions, "tenantId" | "kind" | "expiresAt">, event: keyof typeof EVENT) {
  const { slug } = await seedDemoStore(tx, { ...store, now: new Date(), invoiceTtlHours: env().INVOICE_TTL_HOURS });
  const { verb, ...entry } = EVENT[event];
  await recordAudit(tx, { ...entry, tenantId: store.tenantId, entityType: "tenant", entityId: store.tenantId, summary: `Toko demo ${slug} ${verb}` });
  return slug;
}

const DEADLOCK = "40P01"; // Kode galat Postgres.
const MAX_ATTEMPTS = 3;

// Mengembalikan toko demo ke isi awalnya. false bila tokonya sudah tidak ada.
// Id tokonya tetap, jadi sesi pengunjungnya masih berlaku. Id semua isinya baru, jadi run yang masih berjalan kehilangan
// kuncinya dan tidak bisa menulis apa pun ke toko yang baru.
// onlyIf diperiksa di perintah yang menghapus, jadi toko yang baru saja diisi ulang tidak bisa terhapus lagi.
type Reset = { event: "reset" | "refreshed"; onlyIf?: SQL };
export async function resetDemoStore(tenantId: string, reset: Reset = { event: "reset" }): Promise<boolean> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await withTenant(tenantId, (tx) => refill(tx, tenantId, reset));
    } catch (error) {
      // Penghapusan ini dan run yang sedang menulis bisa saling menunggu. Basis data lalu membatalkan salah satunya.
      const { code } = ((error as Error).cause ?? {}) as { code?: string };
      if (code !== DEADLOCK || attempt === MAX_ATTEMPTS) throw error;
    }
  }
}

async function refill(tx: Tx, tenantId: string, { event, onlyIf }: Reset): Promise<boolean> {
  const isDemo = and(eq(tenants.id, tenantId), ne(tenants.kind, "real"));
  const [old] = await tx.delete(tenants).where(and(isDemo, onlyIf)).returning({ kind: tenants.kind, expiresAt: tenants.expiresAt });
  // Tidak ada yang terhapus: tokonya baru saja dikembalikan tekanan tombol yang lain, belum perlu, atau memang sudah tidak ada.
  if (!old) return (await tx.$count(tenants, isDemo)) > 0;
  await fillDemoStore(tx, { tenantId, ...old }, event);
  return true;
}

export async function storeExists(tenantId: string): Promise<boolean> {
  const rows = await withTenant(tenantId, (tx) => tx.select({ id: tenants.id }).from(tenants));
  return rows.length > 0;
}

// Menghapus toko berarti menghapus semua isinya (on delete cascade di skema).
export async function purgeExpiredSandboxes(maxStores: number) {
  const expired = await withoutTenant((tx) =>
    tx.execute<{ tenant_id: string }>(sql`select tenant_id from internal.expired_sandboxes(${maxStores})`),
  );
  for (const { tenant_id: tenantId } of expired) {
    await withTenant(tenantId, (tx) => tx.delete(tenants).where(eq(tenants.id, tenantId)));
  }
}
