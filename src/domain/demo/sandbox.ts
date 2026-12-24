import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { tenants } from "../../db/schema.ts";
import { seedDemoStore } from "../../db/seed/index.ts";
import { withoutTenant, withTenant } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import { addHours } from "../../lib/time.ts";
import { recordAudit } from "../audit/record.ts";

export async function createSandbox() {
  const { DEMO_SANDBOX_TTL_HOURS, INVOICE_TTL_HOURS } = env();
  const tenantId = randomUUID();
  const now = new Date();
  const expiresAt = addHours(now, DEMO_SANDBOX_TTL_HOURS);

  const { slug } = await withTenant(tenantId, async (tx) => {
    const store = await seedDemoStore(tx, { tenantId, now, expiresAt, invoiceTtlHours: INVOICE_TTL_HOURS });
    await recordAudit(tx, {
      tenantId,
      actorType: "system",
      action: "sandbox.created",
      entityType: "tenant",
      entityId: tenantId,
      summary: `Toko demo ${store.slug} dibuat`,
    });
    return store;
  });
  return { tenantId, slug, expiresAt };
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
