"use client";

import type { ChatView } from "@/agent/console/chats";
import { Problem } from "@/ui/problem";
import { News } from "@/ui/stage/news";
import { ReplyForm } from "@/ui/stage/reply-card";
import { openTaskNote } from "@/ui/stage/sentences";
import { useAction } from "@/ui/use-action";
import { useDraft } from "@/ui/use-draft";
import { useOwnerAct } from "./use-owner-act";

type Chat = Pick<ChatView, "id" | "customerId" | "customerName" | "isBlocked" | "isTakenOver" | "unanswered" | "activity" | "openTask">;

// Memindahkan percakapan antara Restu dan pemilik.
export function HolderButton({ chat: { id, customerId, isTakenOver } }: { chat: Chat }) {
  const act = useOwnerAct(customerId);
  const { isSending, problem, run } = useAction();
  const move = isTakenOver
    ? { label: "Kembalikan ke Restu", busy: "Mengembalikan…", path: "release" }
    : { label: "Ambil alih", busy: "Mengambil alih…", path: "takeover" };
  return (
    <div>
      <button
        type="button"
        aria-disabled={isSending}
        onClick={() => run(() => act(`conversations/${id}/${move.path}`))}
        className="min-h-11 cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-4 font-semibold hover:bg-manual-lembut aria-disabled:cursor-default aria-disabled:opacity-60"
      >
        {isSending ? move.busy : move.label}
      </button>
      <Problem text={problem} />
    </div>
  );
}

// Kabar pekerjaan terakhir Restu di percakapan ini, dengan "Coba lagi" bila ada yang belum selesai.
export function ChatNews({ chat }: { chat: Pick<ChatView, "id" | "customerId" | "activity" | "newsRun" | "timeline"> }) {
  const act = useOwnerAct(chat.customerId);
  const messages = chat.timeline.filter((entry) => entry.kind === "message");
  return <News run={chat.newsRun ?? undefined} activity={chat.activity} chat={messages} onRetry={() => act(`conversations/${chat.id}/retry`)} />;
}

// Kaki percakapan: kotak balasan selama pemilik yang melayani, atau keterangan siapa yang membalas.
export function ChatFooter({ chat, isPaused }: { chat: Chat; isPaused: boolean }) {
  const { id, customerId, customerName, isBlocked, isTakenOver, unanswered, activity, openTask } = chat;
  const act = useOwnerAct(customerId);
  const [text, setText] = useDraft(id);
  if (isTakenOver) {
    const reply = (words: string) => act(`conversations/${id}/reply`, { text: words, messagesSeen: unanswered.length }, id);
    return (
      <>
        {openTask && <p className="mb-3 text-sm font-semibold">{openTaskNote(openTask, isTakenOver)}</p>}
        <ReplyForm label={`Balasanmu untuk ${customerName}`} text={text} onText={setText} onReply={reply} />
      </>
    );
  }
  if (activity === "waiting") return <p className="text-sm text-tinta-2">Restu melanjutkan sesudah kamu memutuskan kartunya.</p>;
  return <p className="text-sm text-tinta-2">{situationOf({ isBlocked, isPaused, activity })} Ambil alih kalau kamu mau membalas sendiri.</p>;
}

function situationOf({ isBlocked, isPaused, activity }: Pick<Chat, "isBlocked" | "activity"> & { isPaused: boolean }): string {
  if (isBlocked) return "Kamu memblokir pelanggan ini, jadi Restu tidak membalas.";
  if (isPaused) return "Restu sedang dijeda, jadi belum ada yang membalas.";
  return activity === "stuck" ? "Restu berhenti sebelum selesai." : "Restu yang membalas di sini.";
}
