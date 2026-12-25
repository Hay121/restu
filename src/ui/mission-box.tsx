"use client";

import { useId, useRef, useState, type SubmitEvent } from "react";
import type { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { Problem } from "./problem";
import { useAction } from "./use-action";

const MIN_LETTERS = 5;
const MAX_LETTERS = 300;

type Props = {
  templates: typeof MISSION_TEMPLATES;
  isBusy: boolean; // Misi sebelumnya belum selesai.
  onSend: (text: string) => Promise<string | null>; // null bila diterima, atau kalimat sebabnya bila tidak.
};

// Perintah tingkat tinggi dari pemilik (PRD §7.5 S6). Templatnya hanya mengisi kotaknya, jadi masih bisa diubah sebelum
// dikirim.
export function MissionBox({ templates, isBusy, onSend }: Props) {
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const { isSending, problem, setProblem, run } = useAction();

  function write(next: string) {
    setText(next);
    setProblem(null);
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (isBusy) return;
    if (text.trim().length < MIN_LETTERS) return setProblem(`Tulis dulu perintahnya, paling sedikit ${MIN_LETTERS} huruf.`);
    if (await run(() => onSend(text.trim()))) setText("");
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={id} className="block font-semibold">
        Perintah untuk Restu
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {templates.map(({ title, text: command }) => (
          <button
            key={title}
            type="button"
            onClick={() => {
              if (isSending) return;
              write(command);
              input.current?.focus();
            }}
            className="min-h-11 cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-3 text-left text-sm hover:bg-manual-lembut"
          >
            {title}
          </button>
        ))}
      </div>
      <textarea
        id={id}
        ref={input}
        rows={2}
        maxLength={MAX_LETTERS}
        value={text}
        readOnly={isSending}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        className="mt-2 field-sizing-content max-h-52 min-h-17 w-full resize-none rounded-m border border-garis-kuat bg-permukaan px-3 py-2"
      />
      <Problem text={problem} />
      {isBusy && (
        <p id={`${id}-sebab`} className="my-1 text-sm text-tinta-2">
          Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.
        </p>
      )}
      <button
        aria-disabled={isSending || isBusy}
        aria-describedby={isBusy ? `${id}-sebab` : undefined}
        className="mt-1 min-h-11 w-full cursor-pointer rounded-m bg-tinta px-5 font-semibold text-kertas sm:w-auto aria-disabled:cursor-default aria-disabled:opacity-60"
      >
        {isSending ? "Mengirim perintahmu…" : "Kirim perintah"}
      </button>
    </form>
  );
}
