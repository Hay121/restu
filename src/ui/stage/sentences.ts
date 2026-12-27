import type { StageView } from "@/agent/trace/stage";
import { midSentence } from "@/ui/mid-sentence";
import type { CardApproval } from "./card-frame";

// Kalimat yang diumumkan ke pemilik. Dipakai di server dan di peramban, jadi tidak ditaruh di berkas "use client".

// Untuk bilah di tab lain, lalu yang lengkap untuk pembaca layar.
type Asking = Pick<CardApproval, "customerName" | "isQuestion" | "isProposal">;
export const askingLine = ({ customerName, isQuestion, isProposal }: Asking) =>
  isProposal ? "Restu mengusulkan batas baru" : `Restu ${isQuestion ? "bertanya soal" : "minta izin untuk"} ${customerName ?? "misimu"}`;

export const askingSentence = ({ card: { title }, ...approval }: Asking & Pick<CardApproval, "card">) =>
  approval.isQuestion ? `${askingLine(approval)}: ${title}` : `${askingLine(approval)}: ${midSentence(title)}.`;

// Pembayaran atau kiriman yang belum diurus Restu. task: tujuan run-nya, misalnya "Mengurus pembayaran KTH-1016".
export function openTaskNote(task: string, isTakenOver: boolean, isOnHold = false): string {
  const what = midSentence(task);
  if (isOnHold) return `Tertunda: ${what}. Nyalakan Restu supaya dilanjutkan.`;
  return isTakenOver ? `Tertunda: ${what}. Kembalikan ke Restu supaya dilanjutkan.` : `Belum selesai: ${what}.`;
}

// Kabar selama agen dijeda. blownBecause hanya terisi bila yang menjeda sekring, bukan pemilik.
export function pausedNote({ blownBecause }: Pick<StageView["agent"], "blownBecause">): string {
  if (blownBecause) return `Sekring putus, jadi Restu berhenti di seluruh toko. ${blownBecause}`;
  return "Restu dijeda. Tidak ada aksi yang berjalan sampai kamu menyalakannya lagi.";
}
