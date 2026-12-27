"use client";

import { LoaderCircle, SendHorizontal, User } from "lucide-react";
import { useId, type Ref, type SubmitEvent } from "react";
import { Avatar } from "@/ui/avatar";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { openTaskNote } from "./sentences";

const QUOTES_SHOWN = 3; // Selebihnya tetap terbaca di percakapannya.

type FormProps = {
  label: string;
  text: string;
  onText: (text: string) => void;
  onReply: (text: string) => Promise<string | null>;
  fieldRef?: Ref<HTMLTextAreaElement>;
  isInChat?: boolean; // Di kaki sebuah obrolan: satu baris yang tumbuh, dengan tombol kirim di sampingnya.
};

// Balasan pemilik sendiri, selama percakapannya ia ambil alih (PRD §7.5, S4).
type CardProps = Omit<FormProps, "label" | "fieldRef" | "isInChat"> & { customerName: string; unanswered: string[]; openTask: string | null };
export const ReplyCard = ({ customerName, unanswered, openTask, ...form }: CardProps) => (
  <div data-kartu className="shadow-kertas">
    <h3 className="flex min-h-11 items-center gap-2 bg-manual px-5 py-1.5 font-extrabold text-kertas @max-3xs:px-3">
      <User size={19} strokeWidth={2.1} className="shrink-0" aria-hidden />
      {unanswered.length > 0 ? `${customerName} menunggu balasanmu` : `Kamu yang melayani ${customerName}`}
    </h3>
    <div className="bg-kertas px-5 pt-4 pb-4 @max-3xs:px-3">
      {unanswered.length > 0 && (
        <div className="mb-3 flex items-start gap-2.5">
          <Avatar name={customerName} size="s" />
          <div className="grid min-w-0 gap-1.5">
            {unanswered.slice(-QUOTES_SHOWN).map((message, index) => (
              <p key={index} className="w-fit rounded-m rounded-tl-none bg-air px-3 py-2 text-sm">
                <span className="line-clamp-4 wrap-anywhere">“{message}”</span>
              </p>
            ))}
          </div>
        </div>
      )}
      {openTask && <p className="mb-3 text-sm">{openTaskNote(openTask, true)}</p>}
      <ReplyForm label="Balasanmu" {...form} />
    </div>
  </div>
);

export function ReplyForm({ label, text, onText, onReply, fieldRef, isInChat = false }: FormProps) {
  const { isSending, problem, setProblem, run } = useAction();
  const id = useId();
  const Icon = isSending ? LoaderCircle : SendHorizontal;
  const verb = isSending ? "Mengirim balasanmu…" : "Kirim balasan";

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!text.trim()) return setProblem("Tulis balasanmu dulu.");
    if (await run(() => onReply(text))) onText("");
  }

  return (
    <form onSubmit={handleSubmit} className={isInChat ? "grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2.5" : ""}>
      <label htmlFor={id} className={isInChat ? "sr-only" : "block text-sm font-bold"}>
        {label}
      </label>
      <textarea
        id={id}
        ref={fieldRef}
        rows={isInChat ? 1 : 2}
        maxLength={500}
        placeholder={isInChat ? "Tulis balasanmu" : undefined}
        value={text}
        readOnly={isSending}
        onChange={(event) => {
          onText(event.target.value);
          setProblem(null);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        className={`isian block w-full resize-none ${isInChat ? "field-sizing-content max-h-36 min-h-13 rounded-l px-4 py-3" : "mt-1.5"}`}
      />
      <div className={isInChat ? "order-last col-span-2" : ""}>
        <Problem text={problem} />
      </div>
      <button aria-disabled={isSending} title={isInChat ? verb : undefined} className={`tombol ${isInChat ? "size-13 rounded-full p-0" : "mt-2.5 w-full"}`}>
        <Icon size={20} strokeWidth={2} className={isSending ? "motion-safe:animate-spin" : ""} aria-hidden /> <span className={isInChat ? "sr-only" : ""}>{verb}</span>
      </button>
    </form>
  );
}
