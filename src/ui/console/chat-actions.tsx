"use client";

import { useRef } from "react";
import type { ChatView } from "@/agent/console/chats";
import { Problem } from "@/ui/problem";
import { News } from "@/ui/stage/news";
import { ReplyForm } from "@/ui/stage/reply-card";
import { openTaskNote } from "@/ui/stage/sentences";
import { useAction } from "@/ui/use-action";
import { useDraft } from "@/ui/use-draft";
import { useOwnerAct } from "./use-owner-act";

type Chat = Pick<ChatView, "id" | "customerId" | "customerName" | "isBlocked" | "isTakenOver" | "unanswered" | "activity" | "openTask">;

// Memindahkan percakapan antara Restu dan pemilik. onTaken: sesudah pemilik memegangnya dan layarnya berganti.
export function HolderButton({ chat: { id, customerId, isTakenOver }, onTaken }: { chat: Chat; onTaken?: () => void }) {
  const act = useOwnerAct(customerId);
  const { isSending, problem, run } = useAction();
  const move = isTakenOver
    ? { label: "Kembalikan ke Restu", busy: "Mengembalikan…", path: "release" }
    : { label: "Ambil alih", busy: "Mengambil alih…", path: "takeover" };
  async function handleClick() {
    const isMoved = await run(() => act(`conversations/${id}/${move.path}`));
    if (isMoved && !isTakenOver) onTaken?.();
  }

  return (
    <>
      <button type="button" aria-disabled={isSending} onClick={handleClick} className="tombol tombol-polos tombol-kecil ml-auto">
        {isSending ? move.busy : move.label}
      </button>
      {problem && (
        <div className="basis-full">
          <Problem text={problem} />
        </div>
      )}
    </>
  );
}

// Kabar pekerjaan terakhir Restu di percakapan ini, dengan "Coba lagi" bila ada yang belum selesai.
export function ChatNews({ chat }: { chat: Pick<ChatView, "id" | "customerId" | "customerName" | "activity" | "newsRun" | "timeline"> }) {
  const act = useOwnerAct(chat.customerId);
  const messages = chat.timeline.filter((entry) => entry.kind === "message");
  return <News run={chat.newsRun ?? undefined} activity={chat.activity} chat={messages} customerName={chat.customerName} onRetry={() => act(`conversations/${chat.id}/retry`)} />;
}

// Kaki percakapan: siapa yang membalas di sini, dan tombol untuk menggantinya. Selama pemilik yang melayani, kotak
// balasannya ada di atasnya. Tombolnya tetap di tempat yang sama di kedua keadaan, supaya fokusnya tidak hilang.
export function ChatFooter({ chat, isPaused }: { chat: Chat; isPaused: boolean }) {
  const { id, customerId, customerName, isTakenOver, unanswered, openTask } = chat;
  const act = useOwnerAct(customerId);
  const [text, setText] = useDraft(id);
  const field = useRef<HTMLTextAreaElement>(null);
  const reply = (words: string) => act(`conversations/${id}/reply`, { text: words, messagesSeen: unanswered.length }, id);
  return (
    <>
      {isTakenOver && (
        <div className="mb-2.5">
          {openTask && <p className="mb-2 text-sm font-semibold">{openTaskNote(openTask, isTakenOver)}</p>}
          <ReplyForm label={`Balasanmu untuk ${customerName}`} text={text} onText={setText} onReply={reply} fieldRef={field} isInChat />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 grow basis-28 text-sm">
          {isTakenOver ? releaseNote(chat, isPaused) : holderNote(chat, isPaused)}
          {/* Di ponsel cukup tombolnya yang bicara, supaya kakinya tidak menghabiskan tempat obrolannya. */}
          {!isTakenOver && chat.activity !== "waiting" && <span className="max-sm:hidden"> Ambil alih kalau kamu mau membalas sendiri.</span>}
        </p>
        <HolderButton chat={chat} onTaken={() => field.current?.focus({ preventScroll: true })} />
      </div>
    </>
  );
}

function holderNote({ isBlocked, activity }: Chat, isPaused: boolean): string {
  if (activity === "waiting") return "Restu melanjutkan sesudah kamu memutuskan kartunya. Kalau kamu ambil alih, kartunya ditarik.";
  if (isBlocked) return "Kamu memblokir pelanggan ini, jadi Restu tidak membalas.";
  if (isPaused) return "Restu sedang dijeda, jadi belum ada yang membalas.";
  return activity === "stuck" ? "Restu berhenti sebelum selesai." : "Restu yang membalas di sini.";
}

function releaseNote({ isBlocked, unanswered }: Chat, isPaused: boolean): string {
  const isAnswering = unanswered.length > 0 && !isBlocked && !isPaused;
  return isAnswering ? "Kalau dikembalikan, Restu yang menjawab." : "Restu diam sampai kamu kembalikan.";
}
