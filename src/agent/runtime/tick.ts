import { withTenant } from "../../db/tenant.ts";
import { purgeExpiredSandboxes } from "../../domain/demo/sandbox.ts";
import { cancelExpiredDrafts } from "../../domain/orders/cancel.ts";
import { listUnfinishedStores } from "../../domain/store/unfinished.ts";
import { logError } from "../../lib/logger.ts";
import { deleteOldCounters } from "../../lib/ratelimit.ts";
import { withdrawApprovals } from "../approvals/decide.ts";
import { closeOldBills } from "./bills.ts";
import { listConversations } from "./conversations.ts";
import { startDueFollowups } from "./events.ts";
import { processInbox } from "./inbox.ts";
import { findMission } from "./missions.ts";
import { syncStoresBehind } from "./telegram.ts";
import { CONVERSATIONS_AT_ONCE, workOn, type Lane } from "./triggers.ts";

const STORES_PER_TICK = 20;

// Penyapu berkala (PRD §6.5). Dipanggil tiap menit, jadi pekerjaan yang tertinggal selesai walau tidak ada yang sedang
// membuka aplikasinya. Dua penyapu boleh berjalan bersamaan: tiap bagiannya mengunci barisnya sendiri, dan satu run
// hanya bisa dipegang satu pekerja.
export async function tick(now = new Date()) {
  await attempt("toko lama gagal dihapus", () => purgeExpiredSandboxes(STORES_PER_TICK));
  await attempt("hitungan lama gagal dihapus", () => deleteOldCounters(now));

  const abandoned: Lane[] = [];
  await attempt("toko yang tertinggal gagal dicari", async () => {
    for (const tenantId of await listUnfinishedStores(STORES_PER_TICK)) {
      await attempt("toko gagal disapu", async () => void abandoned.push(...(await tidy(tenantId, now))), { tenantId });
    }
  });
  await Promise.all([
    ...abandoned.slice(0, CONVERSATIONS_AT_ONCE).map((lane) => workOn(lane)), // Sisanya di menit berikutnya.
    attempt("toko yang tertinggal di Telegram gagal dicari", () => syncStoresBehind(STORES_PER_TICK)),
  ]);
}

// Bagian yang tidak memakai AI: kartu yang waktunya habis ditarik, stok draf dan tagihan yang ditinggal dilepas, kabar penyedia
// yang tertinggal diproses, dan tindak lanjut yang waktunya tiba diantrekan. Hasilnya yang masih harus dikerjakan agen.
async function tidy(tenantId: string, now: Date): Promise<Lane[]> {
  await withdrawApprovals(tenantId, now);
  await withTenant(tenantId, (tx) => cancelExpiredDrafts(tx, tenantId, now));
  const woken = [...(await closeOldBills(tenantId, now)), ...(await processInbox(tenantId))];
  // Sesudah kabar penyedianya, supaya yang baru saja membayar tidak ditindaklanjuti.
  woken.push(...(await withTenant(tenantId, (tx) => startDueFollowups(tx, { tenantId, now }))));
  const conversations = await withTenant(tenantId, (tx) => listConversations(tx, now.getTime()));
  const toWorkOn: Lane[] = conversations.filter(({ id, isAbandoned }) => isAbandoned || woken.includes(id)).map(({ id }) => ({ tenantId, conversationId: id }));
  const mission = await withTenant(tenantId, (tx) => findMission(tx, now.getTime()));
  return mission?.isAbandoned ? [...toWorkOn, { tenantId, conversationId: null }] : toWorkOn;
}

// Satu bagian yang gagal tidak menghalangi yang lain.
async function attempt(event: string, run: () => Promise<void>, ids: { tenantId?: string } = {}) {
  try {
    await run();
  } catch (error) {
    logError(event, ids, error);
  }
}
