import { CODE_MINUTES, redeemLinkCode } from "../../domain/telegram/link.ts";
import { sendMessage } from "../../integrations/telegram/client.ts";
import type { Note, Press } from "../../integrations/telegram/update.ts";
import { env } from "../../lib/env.ts";
import { logError } from "../../lib/logger.ts";
import { takeSlot } from "../../lib/ratelimit.ts";
import { syncTelegram } from "./telegram.ts";

const REPLIES_PER_HOUR = 30;
const HOUR_SECONDS = 3_600;

// Satu kabar dari Telegram. Tidak ada yang menunggu hasilnya, jadi galatnya hanya dicatat.
export async function handleUpdate(update: Press | Note): Promise<void> {
  try {
    if (update.kind === "message") await handleNote(update);
  } catch (error) {
    logError("kabar Telegram gagal diproses", {}, error);
  }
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
