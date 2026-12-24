"use client";

import { useState } from "react";
import type { ChatView } from "@/agent/console/chats";
import { Problem } from "@/ui/problem";
import { News } from "@/ui/stage/news";
import { ReplyForm } from "@/ui/stage/reply-card";
import { useAction } from "@/ui/use-action";
import { useOwnerAct } from "./use-owner-act";

type Chat = Pick<ChatView, "id" | "customerId" | "customerName" | "isTakenOver" | "unanswered" | "activity">;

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

// Kabar pekerjaan terakhir Restu di percakapan ini, dengan "Coba lagi" bila ada pesan yang gagal dijawab.
export function ChatNews({ chat }: { chat: Pick<ChatView, "id" | "customerId" | "activity" | "latestRun" | "timeline"> }) {
  const act = useOwnerAct(chat.customerId);
  const stage = { activity: chat.activity, runs: chat.latestRun ? [chat.latestRun] : [], chat: chat.timeline.filter((entry) => entry.kind === "message") };
  return <News stage={stage} onRetry={() => act(`conversations/${chat.id}/retry`)} />;
}

// Kaki percakapan: kotak balasan selama pemilik yang melayani, atau keterangan siapa yang membalas. Yang sedang diketik
// disimpan di sini, jadi tidak hilang waktu isi layarnya diperbarui.
export function ChatFooter({ chat, isPaused }: { chat: Chat; isPaused: boolean }) {
  const { id, customerId, customerName, isTakenOver, unanswered, activity } = chat;
  const act = useOwnerAct(customerId);
  const [text, setText] = useState("");
  if (isTakenOver) {
    return <ReplyForm label={`Balasanmu untuk ${customerName}`} text={text} onText={setText} onReply={(reply) => act(`conversations/${id}/reply`, { text: reply, messagesSeen: unanswered.length })} />;
  }
  if (activity === "waiting") return <p className="text-sm text-tinta-2">Restu melanjutkan sesudah kamu memutuskan kartunya.</p>;
  const situation = isPaused ? "Restu sedang dijeda, jadi belum ada yang membalas." : activity === "stuck" ? "Restu belum bisa menjawab." : "Restu yang membalas di sini.";
  return <p className="text-sm text-tinta-2">{situation} Ambil alih kalau kamu mau membalas sendiri.</p>;
}
