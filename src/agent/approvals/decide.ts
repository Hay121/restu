import { and, asc, eq, lte, ne, or } from "drizzle-orm";
import { agentRuns, approvals, conversations, customers, tenants, type BulkMessage } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { listUnclaimedMessages, requeueMessages } from "../../domain/conversations/queue.ts";
import { BusinessError } from "../../domain/errors.ts";
import { addNote } from "../../domain/notes/owner-notes.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { findStartedFollowUp } from "../../domain/orders/followup.ts";
import { env } from "../../lib/env.ts";
import { requeueEvent } from "../runtime/events.ts";
import { closeRun } from "../runtime/finish.ts";
import { sendNotice } from "../runtime/notice.ts";
import { contextOf, readState, readStopReason } from "../runtime/state.ts";
import { findTool } from "../tools/registry.ts";
import type { Tool } from "../tools/tool.ts";
import { applyProposal, closeProposal } from "../trust/proposals.ts";
import { updateTrust } from "../trust/record.ts";
import type { Verdict } from "../trust/streak.ts";
import { canonical, isQuestion, isSealed, sealOf, type Approval } from "./seal.ts";

// value: isian di kartunya, misalnya persen diskon atau daftar pesannya. Kosong berarti disetujui apa adanya. Untuk pertanyaan, isinya jawabannya.
// messagesSeen: banyaknya pesan susulan pelanggan yang sudah tampil saat pemilik menekan tombolnya.
// saveAsNote: alasannya sekaligus menjadi Catatan Pemilik.
type Rejection = { kind: "reject"; note?: string; saveAsNote?: boolean };
export type OwnerDecision = { kind: "approve"; value?: unknown; messagesSeen: number } | Rejection;
type Channel = NonNullable<Approval["decidedVia"]>;
// via kosong bila bukan pemilik yang memutuskan.
type Outcome = Pick<Approval, "finalArgs"> & { status: Exclude<Approval["status"], "pending">; note?: string; via?: Channel };
type Run = typeof agentRuns.$inferSelect;
type Pending = Approval & { runId: string; run: Run };
type Withdrawal = { status: "expired" | "cancelled"; note: string };

const CONFIRM = "confirm_payment_manually";
const EXPIRED = "Maaf Kak, pemilik toko belum sempat menjawab, jadi belum ada yang berubah. Kalau masih mau dilanjutkan, balas saja di sini, ya.";

const VERB: Record<Approval["status"], string> = {
  pending: "Menunggu",
  approved: "Disetujui",
  edited_approved: "Disetujui dengan perubahan",
  rejected: "Ditolak",
  expired: "Permintaan izin kedaluwarsa",
  cancelled: "Permintaan izin ditarik",
};
const ANSWER_VERB: Partial<typeof VERB> = { approved: "Dijawab", rejected: "Tidak dijawab" };

const brokenSeal = (approval: Approval) =>
  new BusinessError("BROKEN_SEAL", `Isi kartu ini berubah sejak dibuat, jadi ${isQuestion(approval) ? "jawabanmu tidak terkirim. Tekan Lewati saja." : "tidak bisa disetujui. Tolak saja kartunya."}`);
const notEditable = () => new BusinessError("INVALID_EDIT", "Kartu ini hanya bisa disetujui atau ditolak.");

// Keputusan pemilik. Hanya dipanggil yang sudah memeriksa wewenangnya, yaitu sesi di web atau akun yang tertaut di Telegram,
// dan tidak pernah oleh tool (INV-09).
// Aksinya tidak dikerjakan di sini: run-nya dibangunkan, lalu memeriksa ulang keadaan sebelum mengerjakannya.
export function decideApproval({ tenantId, approvalId, via = "web" }: { tenantId: string; approvalId: string; via?: Channel }, decision: OwnerDecision, now = new Date()) {
  return withTenant(tenantId, async (tx) => {
    const proposal = await takeProposal(tx, approvalId);
    if (proposal) return decideProposal(tx, proposal, decision, { via, now });
    const approval = await takePending(tx, approvalId);
    if (!approval) throw new BusinessError("ALREADY_DECIDED", "Kartu ini sudah diputuskan atau dibatalkan.");
    const withdrawal = await whyWithdrawn(tx, approval, now);
    if (withdrawal) return withdraw(tx, approval, withdrawal);
    if (decision.kind === "reject") return reject(tx, approval, decision, via);

    const tool = findTool(approval.toolName);
    if (!isSealed(approval) || !tool) throw brokenSeal(approval);
    // "Eh, tidak jadi" bisa masuk tepat sebelum tombolnya ditekan. Menolak selalu boleh, menyetujui harus sesudah membacanya.
    const { conversationId } = approval.run;
    if (conversationId && (await listUnclaimedMessages(tx, conversationId)).length > decision.messagesSeen) {
      throw new BusinessError("NEW_MESSAGE", "Pelanggan baru saja menulis lagi. Baca dulu pesannya, lalu putuskan.");
    }
    const { value } = decision;
    // Jawaban bukan ubahan atas permintaan aslinya, jadi statusnya tetap disetujui. Tanpa jawaban, pemeriksaannya gagal.
    if (isQuestion(approval)) return wake(tx, approval, { status: "approved", finalArgs: await checkEdit(tx, approval, tool, value), via });
    if (value === undefined || canonical(value) === canonical(formValue(approval))) return wake(tx, approval, { status: "approved", finalArgs: null, via });
    return wake(tx, approval, { status: "edited_approved", finalArgs: await checkEdit(tx, approval, tool, value), via });
  });
}

// Usulan Naik Kepercayaan bukan aksi agen dan tidak ditunggu run mana pun. Jadi Jeda dan Ambil alih tidak menariknya, dan
// keputusannya langsung berlaku di sini, bukan dikerjakan agen.
async function decideProposal(tx: Tx, proposal: Approval, decision: OwnerDecision, { via, now }: { via: Channel; now: Date }) {
  if (proposal.expiresAt <= now) return settleProposal(tx, proposal, { status: "expired" });
  if (decision.kind === "reject") return settleProposal(tx, proposal, { status: "rejected", note: decision.note, via });
  if (!isSealed(proposal)) throw brokenSeal(proposal);
  if (decision.value !== undefined) throw notEditable();
  await applyProposal(tx, proposal);
  return settleProposal(tx, proposal, { status: "approved", via });
}

async function settleProposal(tx: Tx, proposal: Approval, outcome: Omit<Outcome, "finalArgs">) {
  await record(tx, proposal, { ...outcome, finalArgs: null });
  await closeProposal(tx, proposal, { isDecided: outcome.status !== "expired" });
  return { status: outcome.status, conversationId: null, isProposal: true };
}

// Kartunya sendiri yang dikunci, karena tidak ada run yang bisa dikunci.
async function takeProposal(tx: Tx, approvalId: string): Promise<Approval | null> {
  const isOpen = and(eq(approvals.id, approvalId), eq(approvals.kind, "mandate_change"), eq(approvals.status, "pending"));
  const [proposal] = await tx.select().from(approvals).where(isOpen).for("update");
  return proposal ?? null;
}

const formValue = ({ card: { form } }: Approval) => (form && "value" in form ? form.value : undefined);

// Pemilik boleh melewati ambang yang ia tulis sendiri, tetapi tidak melewati larangan (PRD §5.6). Hanya satu isian di
// kartunya yang bisa ia ubah; sisanya tetap dari permintaan aslinya.
async function checkEdit(tx: Tx, approval: Pending, tool: Tool, value: unknown): Promise<Record<string, unknown>> {
  const { form } = approval.card;
  if (!form) throw notEditable();
  const finalArgs = { ...approval.args, [form.field]: value };
  const parsed = (tool.ownerInput ?? tool.input).safeParse(finalArgs);
  const isUnread = form.field === "messages" && parsed.success && addsRecipient(form.value, parsed.data[form.field]);
  if (!parsed.success || isUnread) throw new BusinessError("INVALID_EDIT", "Isiannya belum benar. Periksa lagi, lalu coba sekali lagi.");

  const ctx = contextOf(await readState(tx, approval.runId), approval.id);
  const facts = await tool.load?.(tx, parsed.data, ctx);
  const decision = tool.rule?.({ input: parsed.data, facts, ctx });
  if (decision?.kind === "DENY") throw new BusinessError("POLICY_DENIED", decision.reason);
  return parsed.data;
}

// Pesan boleh disunting atau dibuang, tetapi penerimanya tetap yang tertulis di kartu, masing-masing satu kali (INV-08).
function addsRecipient(asked: BulkMessage[], kept: BulkMessage[]): boolean {
  const codes = kept.map(({ order_code: code }) => code);
  return new Set(codes).size < codes.length || codes.some((code) => !asked.some((message) => message.order_code === code));
}

// Menarik kartu yang tidak ditunggu lagi: waktunya habis, tokonya dijeda, percakapannya diambil alih pemilik, pelanggannya
// diblokir, pengingatnya tidak diperlukan lagi, atau tagihan yang ingin dilunasi sudah beres. Usulan Naik Kepercayaan hanya ditutup bila waktunya habis.
// Satu transaksi untuk tiap kartu, jadi satu kartu yang sedang diputuskan tidak menahan yang lain.
export async function withdrawApprovals(tenantId: string, now = new Date()) {
  const isStopped = and(eq(approvals.kind, "action"), eq(tenants.agentPaused, true));
  const isReminder = eq(agentRuns.triggerType, "schedule");
  const isConfirmation = eq(approvals.toolName, CONFIRM);
  // Baru perkiraan: whyWithdrawn memeriksa tiap kartunya lagi. Misi tidak punya percakapan.
  const mayBeOver = or(lte(approvals.expiresAt, now), isStopped, ne(conversations.status, "agent"), eq(customers.isBlocked, true), isReminder, isConfirmation);
  const waiting = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: approvals.id })
      .from(approvals)
      .innerJoin(tenants, eq(tenants.id, approvals.tenantId))
      .leftJoin(agentRuns, and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId)))
      .leftJoin(conversations, and(eq(conversations.tenantId, agentRuns.tenantId), eq(conversations.id, agentRuns.conversationId)))
      .leftJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
      .where(and(eq(approvals.status, "pending"), mayBeOver))
      .orderBy(asc(approvals.expiresAt)),
  );
  for (const { id } of waiting) {
    await withTenant(tenantId, async (tx) => {
      const proposal = await takeProposal(tx, id);
      if (proposal) return settleProposal(tx, proposal, { status: "expired" });
      const approval = await takePending(tx, id);
      const withdrawal = approval && (await whyWithdrawn(tx, approval, now));
      if (withdrawal) await withdraw(tx, approval, withdrawal);
    });
  }
}

// Run dikunci lebih dulu, baru kartunya dibaca. Dua keputusan yang datang bersamaan jadi bergantian, dan yang kedua
// tidak menemukan run yang menunggu lagi.
async function takePending(tx: Tx, approvalId: string): Promise<Pending | null> {
  const [card] = await tx.select({ runId: approvals.runId }).from(approvals).where(eq(approvals.id, approvalId));
  if (!card?.runId) return null;
  const waiting = and(eq(agentRuns.id, card.runId), eq(agentRuns.status, "waiting_approval"));
  const [run] = await tx.select().from(agentRuns).where(waiting).for("no key update");
  if (!run) return null;
  const [approval] = await tx.select().from(approvals).where(and(eq(approvals.id, approvalId), eq(approvals.status, "pending")));
  return approval ? { ...approval, runId: run.id, run } : null;
}

// Pemilik sudah memutuskan. Run-nya dibangunkan, dan pekerjanya yang mengerjakan atau menyampaikan hasilnya.
async function wake(tx: Tx, approval: Pending, outcome: Outcome & { status: Verdict }) {
  await record(tx, approval, outcome);
  await updateTrust(tx, approval, outcome.status);
  await tx.update(agentRuns).set({ status: "running" }).where(eq(agentRuns.id, approval.runId));
  return { status: outcome.status, conversationId: approval.run.conversationId };
}

// Catatannya ditulis paling akhir, karena mengunci tokonya. Kalau tidak bisa disimpan, penolakannya ikut batal dan pemilik
// diberi tahu, supaya ia tidak mengira catatannya sudah ada.
async function reject(tx: Tx, approval: Pending, { note, saveAsNote }: Rejection, via: Channel) {
  const decided = await wake(tx, approval, { status: "rejected", finalArgs: null, note, via });
  if (note && saveAsNote && env().FEATURE_TRUST) {
    const { tenantId, toolName } = approval;
    await addNote(tx, { tenantId, text: note, about: findTool(toolName)?.label ?? toolName });
  }
  return decided;
}

// null berarti kartunya masih berlaku.
async function whyWithdrawn(tx: Tx, { run, expiresAt, toolName, args }: Pending, now: Date): Promise<Withdrawal | null> {
  const stopReason = await readStopReason(tx, run);
  if (stopReason) return { status: "cancelled", note: stopReason };
  // Pesanannya telanjur dibayar, atau paketnya sampai. Kartunya tidak boleh menahan urusan yang datang sesudahnya.
  if (run.triggerType === "schedule" && !(await findStartedFollowUp(tx, run.orderId ?? ""))) return { status: "cancelled", note: "yang ditunggu sudah terjadi" };
  // Di misi, kartunya tidak menahan siapa pun, dan pekerjaan lainnya masih menunggu di belakangnya.
  if (toolName === CONFIRM && run.scope !== "mission" && (await findOrder(tx, String(args.order_code), "whole_store")).status !== "awaiting_payment") {
    return { status: "cancelled", note: "tagihannya sudah tidak menunggu dibayar" };
  }
  return expiresAt <= now ? { status: "expired", note: "waktunya habis sebelum diputuskan" } : null;
}

// Aksinya batal, dan run-nya ditutup tanpa bertanya ke model. Bila waktunya habis, pelanggan dikabari dengan kalimat
// tetap dan pertanyaannya tidak diulang sendiri. Bila pemilik yang menghentikannya, pekerjaannya kembali ke antrean.
// Peristiwa tidak bermula dari pertanyaan pelanggan, jadi tidak ada yang perlu dimintai maaf. Misi tidak diulang sendiri:
// pemiliknya yang memberi perintah lagi bila masih perlu.
async function withdraw(tx: Tx, approval: Pending, { status, note }: Withdrawal) {
  const { tenantId, runId, run } = approval;
  const { conversationId, scope } = run;
  await record(tx, approval, { status, finalArgs: null });
  if (conversationId && scope === "customer" && status === "expired") await sendNotice(tx, { tenantId, runId, conversationId, text: EXPIRED });
  await closeRun(tx, approval, { status: "cancelled", note });
  if (conversationId && status === "cancelled") await (scope === "event" ? requeueEvent(tx, run) : requeueMessages(tx, conversationId));
  return { status, conversationId };
}

async function record(tx: Tx, approval: Approval, { status, finalArgs, note, via }: Outcome) {
  const { tenantId, id } = approval;
  const verb = (isQuestion(approval) && ANSWER_VERB[status]) || VERB[status];
  await tx
    .update(approvals)
    .set({ status, finalArgs, decisionNote: note ?? null, decidedAt: new Date(), decidedVia: via ?? null, seal: sealOf({ ...approval, status, finalArgs }) })
    .where(eq(approvals.id, id));
  await recordAudit(tx, {
    tenantId,
    actorType: status === "expired" || status === "cancelled" ? "system" : "owner",
    action: `approval.${status}`,
    entityType: "approval",
    entityId: id,
    summary: `${verb}${via === "telegram" ? " lewat Telegram" : ""}: ${approval.card.title}`,
    data: note ? { note } : {},
  });
}
