// Membuat satu toko demo baru di basis data .env.local. Toko yang sudah ada tidak disentuh.
import { closePool } from "../src/db/client.ts";
import { createSandbox } from "../src/domain/demo/sandbox.ts";
import { formatWib } from "../src/lib/time.ts";

process.loadEnvFile(process.argv[2] ?? ".env.local");

const { slug, expiresAt } = await createSandbox();
await closePool();
console.log(`Toko demo ${slug} dibuat, berlaku sampai ${formatWib(expiresAt)}.`);
