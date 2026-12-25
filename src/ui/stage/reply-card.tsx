"use client";

import { User } from "lucide-react";
import { useId, type SubmitEvent } from "react";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { openTaskNote } from "./sentences";

const QUOTES_SHOWN = 3; // Selebihnya tetap terbaca di percakapannya.

type FormProps = { label: string; text: string; onText: (text: string) => void; onReply: (text: string) => Promise<string | null> };

// Balasan pemilik sendiri, selama percakapannya ia ambil alih (PRD §7.5, S4).
type CardProps = Omit<FormProps, "label"> & { customerName: string; unanswered: string[]; openTask: string | null };
export const ReplyCard = ({ customerName, unanswered, openTask, ...form }: CardProps) => (
  <div className="mt-3 rounded-m border border-garis bg-permukaan p-4 shadow-kartu @max-3xs:p-2">
    <h3 className="flex items-center gap-2 font-semibold text-manual">
      <User size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
      {unanswered.length > 0 ? `${customerName} menunggu balasanmu` : `Kamu yang melayani ${customerName}`}
    </h3>
    {unanswered.slice(-QUOTES_SHOWN).map((message, index) => (
      <p key={index} className="mt-1 line-clamp-4 text-sm wrap-anywhere">
        “{message}”
      </p>
    ))}
    {openTask && <p className="mt-1 text-sm">{openTaskNote(openTask, true)}</p>}
    <div className="mt-3">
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
      <label htmlFor={id} className="block text-sm font-semibold">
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
        className="mt-1 w-full resize-none rounded-m border border-garis-kuat bg-permukaan px-3 py-2"
      />
      <Problem text={problem} />
      <button aria-disabled={isSending} className="mt-1 min-h-11 w-full cursor-pointer rounded-m bg-tinta px-4 font-semibold text-kertas aria-disabled:cursor-default aria-disabled:opacity-60">
        {isSending ? "Mengirim balasanmu…" : "Kirim balasan"}
      </button>
    </form>
  );
}
