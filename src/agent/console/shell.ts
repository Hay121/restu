import { and, asc, eq, inArray } from "drizzle-orm";
import { agentRuns, approvals, mandates, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { openDemoStore } from "../../domain/demo/store.ts";
import { listApprovals } from "../approvals/read.ts";
import { parseMandate } from "../policy/mandate.ts";
import { listConversations } from "../runtime/conversations.ts";
import { readCursor } from "../trace/stage.ts";

const MINUTE_MS = 60_000;
// Jarak bertanya selama agen tidak bekerja. Tidak pernah berhenti, karena di konsol perubahan juga datang dari luar layar
// ini: pelanggan yang menulis, kabar pembayaran, atau tab lain.
const QUIET_CHECK_MS = 5_000;

export type Shell = NonNullable<Awaited<ReturnType<typeof readShell>>>;

// Yang tampil di semua layar konsol: tokonya, status agen, dan siapa saja yang menunggu pemilik. null bila tokonya
// sudah terhapus.
export async function readShell(tx: Tx, now = Date.now()) {
  const store = await openDemoStore(tx);
  if (!store) return null;
  const { mark } = await readMark(tx, now);
  const cards = await listApprovals(tx, new Date(now));
  const chats = await listConversations(tx, now);
  return {
    mark,
    store,
    agent: await readAgent(tx),
    pending: cards.filter(({ status }) => status === "pending").map(({ customerId, customerName, isQuestion, card }) => ({ customerId, customerName, isQuestion, card })),
    // Pelanggan yang tidak akan dijawab Restu sendiri: percakapannya dipegang pemilik, atau Restu gagal menjawabnya.
    needsYou: chats
      .filter(({ isTakenOver, unanswered, activity }) => (isTakenOver && unanswered.length > 0) || activity === "stuck")
      .map(({ customerName, isTakenOver }) => ({ customerName, isTakenOver })),
  };
}

// Kabar singkat untuk layar yang sedang terbuka: apakah isinya sudah berubah, dan kapan bertanya lagi.
// abandoned: percakapan yang ditinggal pekerjanya, di seluruh toko.
export async function readPulse(tx: Tx, now = Date.now()) {
  const [store] = await tx.select({ id: tenants.id }).from(tenants);
  if (!store) return null;
  const { cursor, mark } = await readMark(tx, now);
  const chats = await listConversations(tx, now);
  const [mission] = await tx
    .select({ id: agentRuns.id })
    .from(agentRuns)
    .where(and(eq(agentRuns.scope, "mission"), inArray(agentRuns.status, ["queued", "running"])))
    .limit(1);
  const isAgentBusy = mission !== undefined || chats.some(({ activity }) => activity === "working" || activity === "stopping");
  return {
    cursor,
    mark,
    askAgainMs: isAgentBusy ? 0 : QUIET_CHECK_MS,
    abandoned: chats.filter(({ isAbandoned }) => isAbandoned).map(({ id }) => id),
  };
}

// Penanda isi layar. Berganti bila ada yang berubah di toko, dan tiap kali sisa waktu sebuah kartu berkurang semenit.
async function readMark(tx: Tx, now: number) {
  const cursor = await readCursor(tx);
  const cards = await tx.select({ expiresAt: approvals.expiresAt }).from(approvals).where(eq(approvals.status, "pending")).orderBy(asc(approvals.expiresAt));
  const minutes = cards.map(({ expiresAt }) => Math.ceil((expiresAt.getTime() - now) / MINUTE_MS));
  return { cursor, mark: [cursor, ...minutes].join(".") };
}

async function readAgent(tx: Tx) {
  const [store] = await tx.select({ isPaused: tenants.agentPaused, blownBecause: tenants.pausedReason }).from(tenants);
  const [mandate] = await tx.select().from(mandates);
  if (!store || !mandate) throw new Error("Data toko tidak lengkap.");
  return { ...store, level: parseMandate(mandate.settings).autonomy_level };
}
