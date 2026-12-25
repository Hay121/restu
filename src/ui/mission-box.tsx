"use client";

import { useId, useRef, type RefObject, type SubmitEvent } from "react";
import type { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { Problem } from "./problem";
import { useAction } from "./use-action";

const MIN_LETTERS = 5;
const MAX_LETTERS = 300;

type Props = {
  templates: typeof MISSION_TEMPLATES;
  isBusy: boolean; // Misi sebelumnya belum selesai.
  text: string;
  onText: (text: string) => void;
  onSend: (text: string) => Promise<string | null>; // null bila diterima, atau kalimat sebabnya bila tidak.
  sendRef?: RefObject<HTMLButtonElement | null>;
};

// Perintah tingkat tinggi dari pemilik (PRD §7.5 S6). Templatnya hanya mengisi kotaknya, jadi masih bisa diubah sebelum
// dikirim.
export function MissionBox({ templates, isBusy, text, onText, onSend, sendRef }: Props) {
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const { isSending, problem, setProblem, run } = useAction();

  function write(next: string) {
    onText(next);
    setProblem(null);
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (isBusy) return;
    if (text.trim().length < MIN_LETTERS) return setProblem(`Tulis dulu perintahnya, paling sedikit ${MIN_LETTERS} huruf.`);
    if (await run(() => onSend(text.trim()))) onText("");
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-m border border-garis-kuat bg-permukaan p-3 shadow-kartu sm:p-4">
      <label htmlFor={id} className="block font-semibold">
        Perintah untuk Restu
      </label>
      <textarea
        id={id}
        ref={input}
        rows={2}
        maxLength={MAX_LETTERS}
        value={text}
        placeholder="Tulis perintahmu di sini"
        readOnly={isSending}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        className="mt-1 block field-sizing-content max-h-52 min-h-16 w-full resize-none rounded-s py-1 placeholder:text-tinta-2"
      />
      <Problem text={problem} />
      {isBusy && (
        <p id={`${id}-sebab`} className="mt-1 text-sm text-tinta-2">
          Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {templates.map(({ title, text: command }) => (
          <button
            key={title}
            type="button"
            onClick={() => {
              if (isSending) return;
              write(command);
              input.current?.focus();
            }}
            className="min-h-11 cursor-pointer rounded-m border border-garis-kuat px-3 text-left text-sm hover:bg-manual-lembut"
          >
            {title}
          </button>
        ))}
        <button
          ref={sendRef}
          aria-disabled={isSending || isBusy}
          aria-describedby={isBusy ? `${id}-sebab` : undefined}
          className="ml-auto min-h-11 grow cursor-pointer rounded-m bg-tinta px-5 font-semibold text-kertas aria-disabled:cursor-default aria-disabled:opacity-60 sm:grow-0"
        >
          {isSending ? "Mengirim perintahmu…" : "Kirim perintah"}
        </button>
      </div>
    </form>
  );
}
