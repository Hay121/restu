import { migrateDatabase } from "../../src/db/migrate.ts";

export default async function setup() {
  const { TEST_DATABASE_URL, TEST_DIRECT_DATABASE_URL } = process.env;
  if (!TEST_DATABASE_URL || !TEST_DIRECT_DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL dan TEST_DIRECT_DATABASE_URL belum diisi. Lihat .env.example.");
  }
  await migrateDatabase({ ownerUrl: TEST_DIRECT_DATABASE_URL, appUrl: TEST_DATABASE_URL });
}
