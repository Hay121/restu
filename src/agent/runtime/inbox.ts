import { and, eq, sql } from "drizzle-orm";
import { payments, refunds, shipments } from "../../db/schema.ts";
import { withoutTenant, withTenant } from "../../db/tenant.ts";
import { closeEvent, countAttempt, listOpenEvents, saveEvent, type ProviderEvent } from "../../domain/events/inbox.ts";
import { logError } from "../../lib/logger.ts";
import { settleBill, settleRefund } from "./bills.ts";
import { settleParcel } from "./parcels.ts";

// Toko pemilik satu nomor rujukan. null bila nomornya tidak dikenal, misalnya milik toko demo yang sudah dihapus.
export async function findStoreOf({ provider, providerRef }: Pick<ProviderEvent, "provider" | "providerRef">): Promise<string | null> {
  const [store] = await withoutTenant((tx) =>
    tx.execute<{ tenant_id: string }>(sql`select tenant_id from internal.store_of_provider_ref(${provider}, ${providerRef})`),
  );
  return store?.tenant_id ?? null;
}

// Menyimpan satu kabar, lalu mengerjakan semua kabar di toko itu yang belum selesai. Hasilnya percakapan yang harus
// dilanjutkan agen.
export async function receiveEvent(tenantId: string, event: ProviderEvent): Promise<string[]> {
  await withTenant(tenantId, (tx) => saveEvent(tx, tenantId, event));
  return processInbox(tenantId);
}

// Kabar dari penyedia hanya pemicu: isinya tidak dipercaya. Keadaan sebenarnya selalu ditanyakan balik ke penyedianya, jadi
// kabar yang palsu, kembar, atau terlambat tidak bisa mengubah apa pun yang tidak benar (PRD §6.9).
export async function processInbox(tenantId: string): Promise<string[]> {
  const toWorkOn: string[] = [];
  for (const { id, ...event } of await withTenant(tenantId, listOpenEvents)) {
    // Dihitung sebelum dicoba, jadi kabar yang membuat prosesnya mati pun tidak dicoba tanpa akhir.
    await withTenant(tenantId, (tx) => countAttempt(tx, id));
    try {
      const conversationId = await applyEvent(tenantId, event);
      if (conversationId) toWorkOn.push(conversationId);
      await withTenant(tenantId, (tx) => closeEvent(tx, id));
    } catch (error) {
      logError("kabar penyedia gagal diproses", { tenantId, eventId: id }, error);
    }
  }
  return toWorkOn;
}

// Yang nomornya tidak dikenal, atau dikenal di penyedia lain, dilewati.
async function applyEvent(tenantId: string, { provider, kind, providerRef }: ProviderEvent): Promise<string | null> {
  const isMeant = (table: typeof payments | typeof shipments) => and(eq(table.providerRef, providerRef), sql`${table.provider} = ${provider}`);
  if (kind === "shipment") {
    const [shipment] = await withTenant(tenantId, (tx) => tx.select().from(shipments).where(isMeant(shipments)));
    return shipment ? settleParcel(tenantId, shipment) : null;
  }
  if (kind === "refund") {
    const [refund] = await withTenant(tenantId, (tx) => tx.select().from(refunds).where(eq(refunds.providerRef, providerRef)));
    if (refund && provider !== "biteship") await settleRefund(tenantId, { provider, refund });
    return null;
  }
  const [payment] = await withTenant(tenantId, (tx) => tx.select().from(payments).where(isMeant(payments)));
  return payment ? settleBill(tenantId, payment) : null;
}
