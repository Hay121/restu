import { eq } from "drizzle-orm";
import { customers } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

// Id pelanggan datang dari peramban, jadi bisa saja milik toko lain atau toko yang sudah terhapus.
export async function customerExists(tx: Tx, customerId: string): Promise<boolean> {
  return (await tx.$count(customers, eq(customers.id, customerId))) > 0;
}

export async function findCustomer(tx: Tx, customerId: string) {
  const [customer] = await tx.select().from(customers).where(eq(customers.id, customerId));
  if (!customer) throw new Error("Pelanggan tidak ditemukan.");
  return customer;
}
