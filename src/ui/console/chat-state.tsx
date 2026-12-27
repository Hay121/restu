import { Ban, Bot, CircleX, Hand, Hourglass, User, type LucideIcon } from "lucide-react";
import type { ChatRow } from "@/agent/console/chats";
import { TypingDots } from "@/ui/typing-dots";

// tone: di atas kertas. fill: langsung di atas meja. Tanpa ikon: titik-titik "sedang mengetik".
type Look = { label: string; icon: LucideIcon | null; tone: string; fill: string };

const manual = (label: string, icon: LucideIcon): Look => ({ label, icon, tone: "text-manual", fill: "bg-kertas text-manual" });
const HELD = manual("Kamu yang melayani", User);
const AWAITED = manual("Menunggu balasanmu", User);
const PAUSED = manual("Restu dijeda", Hand);
const BLOCKED = manual("Diblokir", Ban);
const LOOK: Record<ChatRow["activity"], Look> = {
  idle: { label: "Ditangani Restu", icon: Bot, tone: "text-agen", fill: "bg-kertas text-agen" },
  working: { label: "Restu sedang bekerja", icon: null, tone: "text-agen", fill: "bg-kertas text-agen" },
  stopping: manual("Restu sedang berhenti", Hand),
  waiting: { label: "Menunggu restumu", icon: Hourglass, tone: "text-tunggu", fill: "bg-tunggu-isi text-tinta" },
  stuck: { label: "Belum selesai", icon: CircleX, tone: "text-tinta", fill: "bg-kertas text-tinta" },
};
const ASKED: Look = { ...LOOK.waiting, label: "Menunggu jawabanmu" };

// isQuestion: kartu yang ditunggunya sebuah pertanyaan, jadi yang ditunggu jawaban, bukan restu.
type Chat = Pick<ChatRow, "isTakenOver" | "isBlocked" | "activity" | "unanswered"> & { isPaused: boolean; isQuestion?: boolean };

// Siapa yang sedang memegang percakapannya (PRD §7.5 S4), dengan warna kendali yang sama seperti di layar lain.
export function chatLook({ isTakenOver, isBlocked, activity, unanswered, isPaused, isQuestion }: Chat): Look {
  if (activity !== "stopping" && isTakenOver) return unanswered.length > 0 ? AWAITED : HELD;
  if (activity === "waiting" && isQuestion) return ASKED;
  if (activity !== "idle") return LOOK[activity];
  return isBlocked ? BLOCKED : isPaused ? PAUSED : LOOK.idle;
}

// isOnDesk: langsung di atas meja, jadi ditulis di secarik label.
export function ChatState({ isOnDesk = false, ...chat }: Chat & { isOnDesk?: boolean }) {
  const { label, icon: Icon, tone, fill } = chatLook(chat);
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-bold ${isOnDesk ? `min-h-7 rounded-s px-2.5 py-0.5 ${fill}` : tone}`}>
      {Icon ? <Icon size={17} strokeWidth={2} className="shrink-0" aria-hidden /> : <TypingDots className="bg-agen" />} {label}
    </span>
  );
}
