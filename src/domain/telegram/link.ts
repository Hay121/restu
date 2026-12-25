import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNotNull, sql, type SQL } from "drizzle-orm";
import { approvals, telegramCards, telegramLinks, tenants } from "../../db/schema.ts";
import { withoutTenant, withTenant, type Tx } from "../../db/tenant.ts";
import { addMinutes } from "../../lib/time.ts";
import { recordAudit } from "../audit/record.ts";
import { BusinessError } from "../errors.ts";

export const CODE_MINUTES = 10;

// Isinya dari Telegram, bukan dari yang diketik orang.
export type TelegramAccount = { chatId: number; userId: number; name: string };

// Hanya sidik kodenya yang disimpan, jadi orang yang bisa membaca basis data tidak bisa menautkan akunnya sendiri.
const hashOf = (code: string) => createHash("sha256").update(code).digest("base64url");

const event = (tenantId: string, action: "code_created" | "linked" | "unlinked", summary: string) =>
  ({ tenantId, actorType: "owner", action: `telegram.${action}`, entityType: "tenant", entityId: tenantId, summary }) as const;

// Kode sekali pakai untuk menautkan satu akun. Kode sebelumnya batal, sedangkan akun yang sudah tertaut tetap berlaku
// sampai kode barunya dibuka.
export function createLinkCode(tenantId: string, now = new Date()): Promise<string> {
  const code = randomBytes(16).toString("base64url");
  const pending = { codeHash: hashOf(code), codeExpiresAt: addMinutes(now, CODE_MINUTES) };
  return withTenant(tenantId, async (tx) => {
    const [store] = await tx.select({ kind: tenants.kind }).from(tenants);
    if (store?.kind === "judge") {
      throw new BusinessError("SHARED_STORE", "Toko ini dipakai bersama semua juri, jadi tidak bisa ditautkan ke Telegram satu orang. Coba lewat toko demo milikmu sendiri.");
    }
    await tx.insert(telegramLinks).values({ tenantId, ...pending }).onConflictDoUpdate({ target: telegramLinks.tenantId, set: pending });
    await recordAudit(tx, event(tenantId, "code_created", "Kode tautan Telegram dibuat"));
    return code;
  });
}

// Menautkan akun yang membuka kodenya. null bila kodenya salah, sudah dipakai, atau lewat waktu.
export async function redeemLinkCode(code: string, { chatId, userId, name }: TelegramAccount, now = new Date()) {
  const codeHash = hashOf(code);
  const tenantId = await findStore(sql`internal.store_of_telegram_code(${codeHash})`);
  if (!tenantId) return null;
  return withTenant(tenantId, async (tx) => {
    // Barisnya diganti, tidak diubah. Jadi satu kode hanya bisa dipakai sekali, dan akun lama hilang bersama kartu-kartunya.
    const [used] = await tx.delete(telegramLinks).where(and(eq(telegramLinks.codeHash, codeHash), gt(telegramLinks.codeExpiresAt, now))).returning();
    if (!used) return null;
    await tx.insert(telegramLinks).values({ tenantId, chatId, userId, displayName: name, linkedAt: now });
    await recordAudit(tx, event(tenantId, "linked", `Akun Telegram ${name} ditautkan`));
    const [store] = await tx.select({ name: tenants.name }).from(tenants);
    return { tenantId, storeName: store?.name ?? "" };
  });
}

// Akunnya, kartu-kartunya, dan kode yang belum dibuka hilang bersama. Aman diulang.
export function unlinkAccount(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const [link] = await tx.delete(telegramLinks).returning({ name: telegramLinks.displayName });
    if (link) await recordAudit(tx, event(tenantId, "unlinked", link.name ? `Akun Telegram ${link.name} dilepas` : "Kode tautan Telegram dibatalkan"));
  });
}

// null bila belum ada akun yang tertaut, juga bila kodenya sudah dibuat tetapi belum dibuka.
export async function readLinkedAccount(tx: Tx) {
  const { chatId, userId, displayName: name, linkedAt } = telegramLinks;
  const [link] = await tx.select({ chatId, userId, name, linkedAt }).from(telegramLinks).where(isNotNull(chatId));
  return (link as (TelegramAccount & { linkedAt: Date }) | undefined) ?? null; // Terisi semua atau kosong semua (telegram_links_account_whole).
}

export type LinkStatus = Awaited<ReturnType<typeof readLinkStatus>>;

// Untuk halaman Pengaturan. isFailing: kartu terakhir ditolak Telegram, misalnya karena botnya diblokir.
export async function readLinkStatus(tx: Tx) {
  const account = await readLinkedAccount(tx);
  if (!account) return null;
  const isSameCard = and(eq(approvals.tenantId, telegramCards.tenantId), eq(approvals.id, telegramCards.approvalId));
  const [lastCard] = await tx.select({ state: telegramCards.state }).from(telegramCards).innerJoin(approvals, isSameCard).orderBy(desc(approvals.createdAt)).limit(1);
  return { name: account.name, linkedAt: account.linkedAt, isFailing: lastCard?.state === "failed" };
}

// Toko pemilik kartu pada satu pesan. null bila tautannya sudah diganti, dilepas, atau tokonya sudah dikembalikan ke awal.
export const findStoreOfMessage = ({ chatId, messageId }: { chatId: number; messageId: number }) =>
  findStore(sql`internal.store_of_telegram_message(${chatId}, ${messageId})`);

// Toko yang kartunya belum sama dengan pesannya di Telegram, untuk penyapu.
export const listStoresBehind = (max: number) => listStores(sql`internal.stores_behind_on_telegram(${max})`);

const findStore = async (lookUp: SQL) => (await listStores(lookUp))[0] ?? null;

async function listStores(lookUp: SQL): Promise<string[]> {
  const stores = await withoutTenant((tx) => tx.execute<{ tenant_id: string }>(sql`select tenant_id from ${lookUp}`));
  return stores.map(({ tenant_id: tenantId }) => tenantId);
}
