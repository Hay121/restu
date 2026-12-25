import { Ban, Bot, CircleX, Hand, Hourglass, LoaderCircle, User, type LucideIcon } from "lucide-react";
import type { ChatRow } from "@/agent/console/chats";

type Look = { label: string; icon: LucideIcon; tone: string };

const HELD: Look = { label: "Kamu yang melayani", icon: User, tone: "text-manual" };
const PAUSED: Look = { label: "Restu dijeda", icon: Hand, tone: "text-manual" };
const BLOCKED: Look = { label: "Diblokir", icon: Ban, tone: "text-manual" };
const LOOK: Record<ChatRow["activity"], Look> = {
  idle: { label: "Ditangani Restu", icon: Bot, tone: "text-agen" },
  working: { label: "Restu sedang bekerja", icon: LoaderCircle, tone: "text-agen" },
  stopping: { label: "Restu sedang berhenti", icon: Hand, tone: "text-manual" },
  waiting: { label: "Menunggu restu", icon: Hourglass, tone: "text-tunggu" },
  stuck: { label: "Belum selesai", icon: CircleX, tone: "text-tinta" },
};

type Chat = Pick<ChatRow, "isTakenOver" | "isBlocked" | "activity"> & { isPaused: boolean };

// Siapa yang sedang memegang percakapannya (PRD §7.5 S4), dengan warna kendali yang sama seperti di layar lain.
export function ChatState({ isTakenOver, isBlocked, activity, isPaused }: Chat) {
  const calm = isBlocked ? BLOCKED : isPaused ? PAUSED : LOOK.idle;
  const look = activity !== "stopping" && isTakenOver ? HELD : activity === "idle" ? calm : LOOK[activity];
  const { label, icon: Icon, tone } = look;
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${tone}`}>
      <Icon size={16} strokeWidth={1.75} className={`shrink-0 ${Icon === LoaderCircle ? "motion-safe:animate-spin" : ""}`} aria-hidden /> {label}
    </span>
  );
}
