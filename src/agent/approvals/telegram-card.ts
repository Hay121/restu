import { createHmac } from "node:crypto";
import type { ApprovalCard } from "../../db/schema.ts";
import { cut, MAX_MESSAGE_LENGTH, type Buttons } from "../../integrations/telegram/client.ts";
import { env } from "../../lib/env.ts";
import { isSameSecret } from "../../lib/http.ts";
import { formatClock } from "../../lib/time.ts";
import { reasonOf } from "../tools/registry.ts";
import { changeOf } from "./change.ts";
import { canonical, isQuestion, type Approval } from "./seal.ts";

export type PressedCard = { tenantId: string; approvalId: string; messagesSeen: number };
type Shown = { approval: Approval; storeName: string; customerName: string | null; newMessages: string[] }; // Misi dan usulan batas tidak punya pelanggan.

const ACTIONS = ["approve", "reject"] as const;
// Bagian kartu yang sudah terwakili di pesannya. Kartu dengan bagian lain, misalnya gambar, hanya bisa diputuskan di web.
const SHOWN_PARTS: string[] = ["title", "button", "risk", "undo", "impact", "evidence", "quote", "form"] satisfies (keyof ApprovalCard)[];
const MAX_QUOTE = 300; // Di web kutipannya juga dipotong, sesudah empat baris.
const ELSEWHERE = "Yang ini diputuskan di Restu, lewat tombol di bawah.";
const HAS_PICTURE = "Ada gambar yang perlu kamu lihat dulu.";

// Isi satu Kartu Restu sebagai pesan Telegram. Sesudah kartunya selesai, tulisan pelanggannya tidak ikut lagi.
export function cardMessage({ approval, storeName, customerName, newMessages }: Shown): { text: string; buttons: Buttons } {
  const { card, status, tenantId, id, args, policyReason, expiresAt } = approval;
  if (status !== "pending") return { text: `${storeName}\n${card.title}\n\n${verdictOf(approval)}`, buttons: [] };

  const reason = reasonOf(args);
  const text = paragraphs([
    `${storeName} butuh ${isQuestion(approval) ? "jawabanmu" : "restumu"} sebelum pukul ${formatClock(expiresAt)} WIB`,
    card.title,
    card.quote && `${customerName ?? "Perintahmu"}: “${cut(card.quote, MAX_QUOTE)}”`,
    lines([reason && `Alasan Restu: ${reason}`, `Kenapa ditanyakan: ${policyReason}`]),
    lines(card.impact.map(({ label, before, after }) => `${label}: ${before ? `${before} menjadi ` : ""}${after}`)),
    lines(card.evidence),
    `Risiko ${card.risk}. ${card.undo}`,
    newMessages.length > 0 && lines([`${customerName ?? "Pelanggan"} menulis lagi:`, ...newMessages.map((message) => `“${message}”`)]),
  ]);

  const open = { text: "Buka di Restu", url: `${env().APP_URL}/restu` };
  const hasLongForm = card.form?.field === "answer" || card.form?.field === "messages";
  const isShownWhole = text.length <= MAX_MESSAGE_LENGTH && Object.keys(card).every((part) => SHOWN_PARTS.includes(part));
  // Yang tidak terbaca seluruhnya di sini juga tidak bisa disetujui di sini, dan Batas Kuasa hanya diubah dari web.
  if (isProposal(approval) || hasLongForm || !isShownWhole) {
    const where = card.picture ? `${HAS_PICTURE} ${ELSEWHERE}` : ELSEWHERE;
    return { text: paragraphs([cut(text, MAX_MESSAGE_LENGTH - where.length - 2), where]), buttons: [[open]] };
  }
  const pressed = { tenantId, approvalId: id, messagesSeen: newMessages.length };
  return { text, buttons: [[{ text: "Setujui", data: signed(pressed, "approve") }, { text: "Tolak", data: signed(pressed, "reject") }], [open]] };
}

// Aksi di tombol yang ditekan. null bila tombolnya bukan buatan server untuk kartu ini dengan isi yang sedang tampil.
export const readAction = (card: PressedCard, data: string) => ACTIONS.find((action) => isSameSecret(data, signed(card, action))) ?? null;

// Tanda tangannya mengikat toko, kartu, aksi, dan banyaknya pesan susulan yang tertulis di kartunya. Jadi tombol dari
// tampilan sebelum pelanggan menulis lagi tidak berlaku. Paling panjang 51 byte, dan batas Telegram 64.
const signed = ({ tenantId, approvalId, messagesSeen }: PressedCard, action: (typeof ACTIONS)[number]) => {
  const content = canonical({ purpose: "telegram", tenantId, approvalId, messagesSeen, action });
  return `${action}:${createHmac("sha256", env().APPROVAL_HMAC_SECRET).update(content).digest("base64url")}`;
};

const isProposal = ({ kind }: Approval) => kind === "mandate_change"; // Naik Kepercayaan: tidak ada agen yang menunggunya.

function verdictOf(approval: Approval): string {
  const { status, decidedAt, decidedVia } = approval;
  if (status === "expired") return `Waktunya habis sebelum diputuskan, jadi ${isProposal(approval) ? "batasnya tetap" : "tidak ada yang dikerjakan"}.`;
  if (!decidedAt || status === "cancelled") return "Dibatalkan sebelum diputuskan, jadi tidak ada yang dikerjakan.";

  const isAnswer = isQuestion(approval), isRejected = status === "rejected";
  const verb = isAnswer ? (isRejected ? "Dilewati" : "Dijawab") : isRejected ? "Ditolak" : "Direstui";
  const change = changeOf(approval);
  const next = `Restu melanjutkan${isRejected ? ` tanpa ${isAnswer ? "jawabanmu" : "aksi ini"}` : ""}.`;
  const nextLimit = isRejected ? "Batasnya tetap." : "Batas baru berlaku mulai permintaan berikutnya.";
  return lines([
    `${verb} lewat ${decidedVia === "telegram" ? "Telegram" : "web"} pukul ${formatClock(decidedAt)} WIB.`,
    change && (isAnswer ? `Jawabanmu: ${change}` : `Kamu mengubahnya jadi ${change}.`),
    isProposal(approval) ? nextLimit : next,
  ]);
}

type Part = string | null | false;
const lines = (parts: Part[]) => parts.filter(Boolean).join("\n");
const paragraphs = (parts: Part[]) => parts.filter(Boolean).join("\n\n");
