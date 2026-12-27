import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { lockConversation, readRecipient, sendOwnerMessage } from "../../domain/conversations/messages.ts";
import { listUnansweredMessages, requeueMessages } from "../../domain/conversations/queue.ts";
import { transferConversation } from "../../domain/conversations/transfer.ts";
import { setBlocked } from "../../domain/customers/block.ts";
import { BusinessError } from "../../domain/errors.ts";
import { pauseStore, resumeStore } from "../../domain/store/pause.ts";
import { withdrawApprovals } from "../approvals/decide.ts";
import { listConversations } from "./conversations.ts";
import { listStuckEvents, requeueEvent } from "./events.ts";

// Tombol kendali pemilik. Hanya dipanggil rute yang sudah memeriksa sesinya, tidak pernah oleh tool.
// Jeda, Ambil Alih, dan Blokir menyimpan tandanya lebih dulu di transaksi tersendiri, baru menarik kartu yang menunggu. Run
// yang sedang dikerjakan berhenti sendiri di batas langkah berikutnya, karena pekerjanya selalu membaca ulang keadaan.

type ConversationRef = { tenantId: string; conversationId: string };

export async function pauseAgent(tenantId: string) {
  await withTenant(tenantId, (tx) => pauseStore(tx, tenantId));
  await withdrawApprovals(tenantId);
}

// Mengembalikan percakapan yang sekarang harus dikerjakan agen.
export function resumeAgent(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    await resumeStore(tx, tenantId);
    return (await listConversations(tx)).filter(({ activity }) => activity === "working").map(({ id }) => id);
  });
}

export async function blockCustomer(tenantId: string, customerId: string) {
  await withTenant(tenantId, (tx) => setBlocked(tx, { tenantId, customerId }, true));
  await withdrawApprovals(tenantId);
}

// Mengembalikan percakapannya bila ada pesan yang menunggu selama ia diblokir.
export function unblockCustomer(tenantId: string, customerId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    await setBlocked(tx, { tenantId, customerId }, false);
    return (await listConversations(tx)).filter((chat) => chat.customerId === customerId && chat.activity === "working").map(({ id }) => id);
  });
}

export async function takeOver(ref: ConversationRef) {
  await inConversation(ref, (tx) => transferConversation(tx, ref, "taken_over"));
  await withdrawApprovals(ref.tenantId);
}

// Yang belum sempat dibalas pemilik menjadi tugas agen lagi.
export const release = (ref: ConversationRef) =>
  inConversation(ref, async (tx) => {
    if (await transferConversation(tx, ref, "released")) await requeueMessages(tx, ref.conversationId);
  });

// messagesSeen: banyaknya pesan yang belum terjawab yang sudah tampil saat pemilik menekan tombolnya. Balasannya menjawab
// semuanya, jadi pesan yang belum ia baca tidak boleh ikut.
export const replyAsOwner = ({ text, messagesSeen, ...ref }: ConversationRef & { text: string; messagesSeen: number }) =>
  inConversation(ref, async (tx) => {
    const { isTakenOver } = await readRecipient(tx, ref.conversationId);
    if (!isTakenOver) throw new BusinessError("NOT_TAKEN_OVER", "Ambil alih dulu percakapannya, supaya balasanmu tidak bertabrakan dengan Restu.");
    if ((await listUnansweredMessages(tx, ref.conversationId)).length > messagesSeen) {
      throw new BusinessError("NEW_MESSAGE", "Pelanggan baru saja menulis lagi. Baca dulu pesannya, lalu kirim balasanmu.");
    }
    await sendOwnerMessage(tx, { ...ref, text });
  });

// "Coba lagi", untuk pesan dan peristiwa yang tidak akan dicoba agen dengan sendirinya: run-nya gagal, waktu restunya
// habis, atau sudah tiga kali dihentikan.
export const retry = (ref: ConversationRef) =>
  inConversation(ref, async (tx) => {
    const conversation = (await listConversations(tx)).find(({ id }) => id === ref.conversationId);
    if (conversation?.activity !== "stuck") throw new BusinessError("NOTHING_TO_RETRY", "Tidak ada yang perlu dicoba lagi di percakapan ini.");
    await requeueMessages(tx, ref.conversationId, { isFreshStart: true });
    for (const run of await listStuckEvents(tx)) {
      if (run.conversationId === ref.conversationId) await requeueEvent(tx, run, { isFreshStart: true });
    }
    await recordAudit(tx, {
      tenantId: ref.tenantId,
      actorType: "owner",
      action: "conversation.retried",
      entityType: "conversation",
      entityId: ref.conversationId,
      summary: "Pemilik meminta Restu mencoba lagi",
    });
  });

// Baris percakapannya dikunci, jadi tombol yang ditekan bersamaan dengan pesan masuk atau run yang sedang ditutup
// dikerjakan bergantian.
function inConversation<T>({ tenantId, conversationId }: ConversationRef, run: (tx: Tx) => Promise<T>): Promise<T> {
  return withTenant(tenantId, async (tx) => {
    if (!(await lockConversation(tx, conversationId))) throw new BusinessError("NOT_FOUND", "Percakapan ini tidak ada di tokomu.");
    return run(tx);
  });
}
