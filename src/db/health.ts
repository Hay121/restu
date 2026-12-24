import { sql } from "drizzle-orm";
import type { Tx } from "./client.ts";

// Peran yang bisa melewati RLS membuat pemisah antar toko tidak berlaku, tanpa tanda apa pun.
export async function canBypassRls(tx: Tx): Promise<boolean> {
  const [role] = await tx.execute<{ bypasses: boolean }>(
    sql`select rolsuper or rolbypassrls as bypasses from pg_roles where rolname = current_user`,
  );
  return role?.bypasses ?? true;
}
