"use client";

import { SendHorizontal, User } from "lucide-react";
import { useId, type SubmitEvent } from "react";
import { Avatar } from "@/ui/avatar";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { openTaskNote } from "./sentences";

const QUOTES_SHOWN = 3; // Selebihnya tetap terbaca di percakapannya.

type FormProps = { label: string; text: string; onText: (text: string) => void; onReply: (text: string) => Promise<string | null> };

// Balasan pemilik sendiri, selama percakapannya ia ambil alih (PRD §7.5, S4).
type CardProps = Omit<FormProps, "label"> & { customerName: string; unanswered: string[]; openTask: string | null };
export const ReplyCard = ({ customerName, unanswered, openTask, ...form }: CardProps) => (
  <div className="shadow-kertas">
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
              <p key={index} className="line-clamp-4 w-fit rounded-m rounded-tl-none bg-air px-3 py-2 text-sm wrap-anywhere">
                “{message}”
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

export function ReplyForm({ label, text, onText, onReply }: FormProps) {
  const { isSending, problem, setProblem, run } = useAction();
  const id = useId();

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!text.trim()) return setProblem("Tulis balasanmu dulu.");
    if (await run(() => onReply(text))) onText("");
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={id} className="block text-sm font-bold">
        {label}
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={500}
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
        className="isian mt-1.5 block w-full resize-none"
      />
      <Problem text={problem} />
      <button aria-disabled={isSending} className="tombol mt-2.5 w-full">
        <SendHorizontal size={19} strokeWidth={2} aria-hidden /> {isSending ? "Mengirim balasanmu…" : "Kirim balasan"}
      </button>
    </form>
  );
}
