"use client";

import { LoaderCircle, Paperclip, SendHorizontal, Store } from "lucide-react";
import type { RefObject, SubmitEvent } from "react";
import type { StageView } from "@/agent/trace/stage";
import { ChatPicture } from "@/ui/chat-picture";
import { LinkedText } from "@/ui/linked-text";

type Message = StageView["chat"][number];
type Props = {
  storeName: string;
  customerName: string;
  chat: Message[];
  isTakenOver: boolean;
  activity: StageView["activity"];
  isLoading: boolean;
  isSlow: boolean;
  problem: string | null;
  sendRef: RefObject<HTMLButtonElement | null>;
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  isSending: boolean;
  proof: "unavailable" | "available" | "attached"; // Bukti transfer contoh yang bisa ikut dikirim.
  onProof: (isAttached: boolean) => void;
  emptyHint?: string;
};

const LOOK: Record<Message["sender"], { name: string; bubble: string }> = {
  customer: { name: "Pelanggan", bubble: "ml-auto bg-tinta text-kertas" },
  agent: { name: "Restu, asisten AI", bubble: "bg-agen-lembut" },
  owner: { name: "Pemilik toko", bubble: "bg-manual-lembut" },
  system: { name: "Pesan otomatis", bubble: "border border-garis" },
};

export function Phone({ storeName, customerName, chat, isTakenOver, activity, isLoading, isSlow, problem, sendRef, draft, onDraft, onSend, isSending, proof, onProof, emptyHint = "Tekan langkah di atas untuk mengisi teksnya, atau tulis pesanmu sendiri." }: Props) {
  const progress = {
    working: isSlow ? "Masih dikerjakan. Model AI sedang lambat." : "Restu sedang bekerja",
    stopping: "Restu sedang berhenti",
    waiting: null,
    stuck: null,
    idle: null,
  }[activity];
  const isAttached = proof === "attached";

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (draft.trim() && !isSending) onSend();
  }

  return (
    <section aria-label={`Ponsel ${customerName}`} className="flex h-full flex-col overflow-hidden rounded-l border-[6px] border-tinta bg-permukaan">
      <header className="flex items-center gap-3 border-b border-garis px-4 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-manual-lembut">
          <Store size={20} strokeWidth={1.75} aria-hidden />
        </span>
        <div>
          <h2 className="leading-tight font-semibold">{storeName}</h2>
          <p className="text-xs text-tinta-2">{isTakenOver ? "Dilayani pemilik toko" : "Dilayani Restu, asisten AI"}</p>
        </div>
      </header>

      {/* Dibalik supaya selalu menempel ke pesan terbaru tanpa JavaScript. */}
      <div className="panel-gulung flex min-h-0 flex-1 flex-col-reverse" tabIndex={0} role="log" aria-label="Percakapan">
        {chat.length === 0 ? (
          <p className="m-auto max-w-64 px-3 py-8 text-center text-tinta-2">
            {isLoading ? "Membuka percakapan…" : `Belum ada percakapan. ${emptyHint}`}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 px-3 py-4">
            {chat.map((message) => (
              <Bubble key={message.id} {...message} />
            ))}
            {progress && (
              <p className="flex items-center gap-2 text-sm text-tinta-2">
                <LoaderCircle size={16} strokeWidth={1.75} className="motion-safe:animate-spin" aria-hidden />
                {progress}
              </p>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="scroll-mb-3 border-t border-garis p-3">
        {problem && (
          <p role="alert" className="mb-2 text-sm font-semibold text-tolak">
            {problem}
          </p>
        )}
        {proof !== "unavailable" && (
          <p className={`mb-2 flex flex-wrap items-center gap-x-2 rounded-s px-2 text-sm ${isAttached ? "bg-manual-lembut font-semibold" : ""}`}>
            <Paperclip size={16} strokeWidth={1.75} aria-hidden />
            {isAttached ? "Bukti transfer contoh terlampir" : "Bukti transfer contoh"}
            <button type="button" onClick={() => onProof(!isAttached)} className="ml-auto min-h-11 cursor-pointer px-2 font-semibold underline underline-offset-4">
              {isAttached ? "Lepas" : "Lampirkan"}
            </button>
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            aria-label={`Pesan dari ${customerName}`}
            aria-describedby="catatan-demo"
            placeholder="Tulis pesan"
            rows={3}
            value={draft}
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
            className="min-w-0 flex-1 resize-none rounded-m border border-garis-kuat bg-permukaan px-3 py-2 placeholder:text-tinta-2"
          />
          <button
            ref={sendRef}
            aria-disabled={isSending || !draft.trim()}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-m bg-tinta text-kertas aria-disabled:cursor-default aria-disabled:bg-manual"
          >
            {isSending ? (
              <LoaderCircle size={20} strokeWidth={1.75} className="motion-safe:animate-spin" aria-hidden />
            ) : (
              <SendHorizontal size={20} strokeWidth={1.75} aria-hidden />
            )}
            <span className="sr-only">{isSending ? "Mengirim" : "Kirim"}</span>
          </button>
        </div>
        <p id="catatan-demo" className="mt-2 text-xs text-tinta-2">
          Ini demo. Jangan tulis alamat atau nomor aslimu.
        </p>
      </form>
    </section>
  );
}

function Bubble({ sender, text, picture, time }: Message) {
  const { name, bubble } = LOOK[sender];
  return (
    <div className={`w-fit max-w-[88%] rounded-m px-3 py-2 ${bubble}`}>
      <p className={sender === "customer" ? "sr-only" : "text-xs font-semibold"}>{name}</p>
      {picture && <ChatPicture url={picture} />}
      <p className="wrap-anywhere whitespace-pre-line text-wrap">{sender === "customer" ? text : <LinkedText text={text} />}</p>
      <p className="mt-1 text-right text-xs opacity-80">{time}</p>
    </div>
  );
}
