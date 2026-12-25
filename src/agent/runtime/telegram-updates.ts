import { and, eq } from "drizzle-orm";
import { telegramCards, telegramLinks } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { BusinessError } from "../../domain/errors.ts";
import { CODE_MINUTES, findStoreOfMessage, redeemLinkCode } from "../../domain/telegram/link.ts";
import { answerPress, sendMessage } from "../../integrations/telegram/client.ts";
import type { Note, Press } from "../../integrations/telegram/update.ts";
import { env } from "../../lib/env.ts";
import { logError } from "../../lib/logger.ts";
import { takeSlot } from "../../lib/ratelimit.ts";
import { decideApproval, type OwnerDecision } from "../approvals/decide.ts";
import type { Approval } from "../approvals/seal.ts";
import { readAction } from "../approvals/telegram-card.ts";
import { syncTelegram } from "./telegram.ts";
import { workOn, type Lane } from "./triggers.ts";

const REPLIES_PER_HOUR = 30;
const HOUR_SECONDS = 3_600;

type Reply = { text: string; isAlert?: boolean }; // isAlert: harus ditutup sendiri oleh pembacanya.
const OUTCOMES: Partial<Record<Approval["status"], Reply>> = {
  approved: { text: "Direstui. Restu melanjutkan." },
  rejected: { text: "Ditolak. Restu melanjutkan tanpa aksi ini." },
  expired: { text: "Waktunya sudah habis, jadi tidak ada yang dikerjakan.", isAlert: true },
  cancelled: { text: "Kartunya sudah dibatalkan sebelum diputuskan, jadi tidak ada yang dikerjakan.", isAlert: true },
};

// Satu kabar dari Telegram. Tidak ada yang menunggu hasilnya, jadi galatnya hanya dicatat.
export async function handleUpdate(update: Press | Note): Promise<void> {
  try {
    await (update.kind === "press" ? handlePress(update) : handleNote(update));
  } catch (error) {
    logError("kabar Telegram gagal diproses", {}, error);
  }
}

// Keputusan lewat tombol. Penolakan dan gangguan pun harus dijawab, karena tanpa jawaban tombolnya tampak terus memuat.
async function handlePress(press: Press) {
  let card: Card | null = null;
  let lane: Lane | null = null;
  let reply: Reply;
  try {
    card = await findCard(press);
    const { tenantId, approvalId, decision } = authorize(press, card);
    const { status, conversationId } = await decideApproval({ tenantId, approvalId, via: "telegram" }, decision);
    lane = { tenantId, conversationId };
    reply = OUTCOMES[status] ?? { text: "Keputusanmu tersimpan." };
  } catch (error) {
    if (!(error instanceof BusinessError)) logError("keputusan lewat Telegram gagal", { tenantId: card?.tenantId }, error);
    reply = { text: error instanceof BusinessError ? error.message : "Belum tersimpan karena ada gangguan. Coba sekali lagi.", isAlert: true };
  }
  await answerPress({ pressId: press.pressId, ...reply }).catch((error: unknown) => logError("tombol Telegram tidak terjawab", { tenantId: card?.tenantId }, error));
  // Sesudah ditolak pun pesannya disamakan: kartunya mungkin sudah diputuskan di web, atau pelanggannya menulis lagi.
  await Promise.all([card && syncTelegram(card.tenantId), lane && workOn(lane)]);
}

type Card = NonNullable<Awaited<ReturnType<typeof findCard>>>;

// Kartu di pesan yang tombolnya ditekan, beserta akun yang boleh memutuskannya. null bila tautannya sudah berganti.
async function findCard({ message }: Press) {
  const tenantId = message && (await findStoreOfMessage(message));
  if (!tenantId) return null;
  const isPressed = and(eq(telegramCards.chatId, message.chatId), eq(telegramCards.messageId, message.messageId));
  const [card] = await withTenant(tenantId, (tx) =>
    tx
      .select({ approvalId: telegramCards.approvalId, messagesSeen: telegramCards.messagesSeen, ownerId: telegramLinks.userId })
      .from(telegramCards)
      .innerJoin(telegramLinks, eq(telegramLinks.tenantId, telegramCards.tenantId))
      .where(isPressed),
  );
  return card ? { tenantId, ...card } : null;
}

// Wewenang diperiksa dari data di server, tidak dari tulisan di tombolnya (PRD §5.6, INV-09): kartunya masih dikenal, yang
// menekan akun yang tertaut, dan tombolnya buatan server untuk kartu ini dengan isi yang sedang tampil.
function authorize({ userId, data }: Press, card: Card | null): { tenantId: string; approvalId: string; decision: OwnerDecision } {
  if (!card) throw new BusinessError("UNKNOWN_CARD", "Kartu ini tidak berlaku lagi. Yang masih menunggu ada di Restu.");
  const { tenantId, approvalId, messagesSeen, ownerId } = card;
  if (userId !== ownerId) throw new BusinessError("NOT_OWNER", "Kartu ini hanya bisa diputuskan akun yang tertaut ke tokonya.");
  const action = readAction(card, data);
  if (!action) throw new BusinessError("STALE_BUTTON", "Kartunya berubah sejak tombol ini dikirim. Baca lagi isinya, lalu putuskan.");
  return { tenantId, approvalId, decision: action === "approve" ? { kind: "approve", messagesSeen } : { kind: "reject" } };
}

// Pesan ke bot. Yang dikerjakan hanya kode dari halaman Pengaturan, yang dikirim Telegram sebagai "/start <kode>".
async function handleNote({ text, ...account }: Note) {
  const { chatId } = account;
  if (!(await takeSlot({ scope: `telegram:${chatId}`, limit: REPLIES_PER_HOUR, windowSeconds: HOUR_SECONDS, now: new Date() }))) return;
  const code = /^\/start ([\w-]{1,64})$/.exec(text.trim())?.[1];
  const linked = code ? await redeemLinkCode(code, account) : null;
  const buttons = linked ? [] : [[{ text: "Buka Pengaturan", url: `${env().APP_URL}/pengaturan` }]];
  const reply = linked ? welcome(linked.storeName) : code ? INVALID_CODE : NOTHING_HERE;
  await sendMessage({ chatId, text: reply, buttons }).catch((error: unknown) => logError("balasan Telegram gagal terkirim", { tenantId: linked?.tenantId }, error));
  if (linked) await syncTelegram(linked.tenantId);
}

const welcome = (storeName: string) =>
  `Akun ini sekarang menerima Kartu Restu dari ${storeName}.\n\nSetiap kali Restu butuh keputusanmu, kartunya datang ke sini. Tautannya bisa kamu lepas kapan saja di halaman Pengaturan.`;
const INVALID_CODE = `Tautan ini tidak berlaku lagi. Satu tautan hanya bisa dipakai sekali, dalam ${CODE_MINUTES} menit.\n\nBuat yang baru di halaman Pengaturan.`;
const NOTHING_HERE = "Bot ini hanya mengirim Kartu Restu, jadi pesanmu tidak dibaca siapa pun.\n\nUntuk menautkan tokomu, buka halaman Pengaturan di Restu, lalu tekan Tautkan Telegram.";
