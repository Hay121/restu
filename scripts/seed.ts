// Membuat satu toko demo baru di basis data .env.local. Toko yang sudah ada tidak disentuh.
import { randomUUID } from "node:crypto";
import { closePool } from "../src/db/client.ts";
import { seedDemoStore } from "../src/db/seed/index.ts";
import { withTenant } from "../src/db/tenant.ts";
import { env } from "../src/lib/env.ts";
import { addHours, formatWib } from "../src/lib/time.ts";

process.loadEnvFile(process.argv[2] ?? ".env.local");

const { DEMO_SANDBOX_TTL_HOURS, INVOICE_TTL_HOURS } = env();
const tenantId = randomUUID();
const now = new Date();
const expiresAt = addHours(now, DEMO_SANDBOX_TTL_HOURS);

const { slug } = await withTenant(tenantId, (tx) =>
  seedDemoStore(tx, { tenantId, now, expiresAt, invoiceTtlHours: INVOICE_TTL_HOURS }),
);
await closePool();
console.log(`Toko demo ${slug} dibuat, berlaku sampai ${formatWib(expiresAt)}.`);
