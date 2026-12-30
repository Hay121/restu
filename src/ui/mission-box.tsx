"use client";

import Link from "next/link";
import { useId, useRef, type RefObject, type SubmitEvent } from "react";
import type { MissionTemplate } from "@/domain/demo/scenarios";
import { MissionArt } from "./mission-art";
import { Problem } from "./problem";
import { useAction } from "./use-action";

const MIN_LETTERS = 5;
const MAX_LETTERS = 300;
const BUSY = "Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.";

type Props = {
  templates?: readonly MissionTemplate[]; // Contoh perintahnya, bila ditawarkan.
  isBusy: boolean; // Misi sebelumnya belum selesai.
  text: string;
  onText: (text: string) => void;
  onSend: (text: string) => Promise<string | null>; // null bila diterima, atau kalimat sebabnya bila tidak.
  sendRef?: RefObject<HTMLButtonElement | null>;
  isBoxFirst?: boolean; // Dibuka dengan perintah yang sudah tertulis, jadi contohnya di bawah kotaknya.
};

// Perintah tingkat tinggi dari pemilik (PRD §7.5 S6). Templatnya hanya mengisi kotaknya, jadi masih bisa diubah sebelum
// dikirim.
export function MissionBox({ templates = [], isBusy, text, onText, onSend, sendRef, isBoxFirst = false }: Props) {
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

  const examples = !isBusy && templates.length > 0 && (
    <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-3 @2xl:gap-4">
      {templates.map((template) => (
        <Template
          key={template.title}
          {...template}
          onPick={() => {
            if (isSending) return;
            write(template.text);
            input.current?.focus();
          }}
        />
      ))}
    </div>
  );
  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-y-4">
      <label htmlFor={id} className="block text-xl font-extrabold">
        Perintah untuk Restu
      </label>
      {!isBoxFirst && examples}
      {isBusy && (
        <p id={`${id}-sebab`} className="font-semibold">
          {BUSY}
        </p>
      )}
      <div className="min-w-0 bg-kertas px-5 pt-4 pb-5 shadow-kertas">
        {/* Kertas bergaris seperti buku tulis. Tinggi barisnya sama dengan jarak garisnya. */}
        <textarea
          id={id}
          ref={input}
          rows={3}
          maxLength={MAX_LETTERS}
          value={text}
          placeholder={examples ? "Atau tulis perintahmu sendiri di sini" : "Tulis perintahmu"}
          readOnly={isSending}
          onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          className="block field-sizing-content max-h-64 min-h-24 w-full min-w-0 resize-none bg-[repeating-linear-gradient(transparent_0_calc(2rem-1.5px),var(--color-garis)_calc(2rem-1.5px)_2rem)] bg-local text-lg leading-8 outline-offset-4 placeholder:text-tinta-2"
        />
        <Problem text={problem} />
        <button ref={sendRef} aria-disabled={isSending || isBusy} aria-describedby={isBusy ? `${id}-sebab` : undefined} className="tombol mt-5 w-full @2xl:ml-auto @2xl:flex @2xl:w-auto">
          {isSending ? "Mengirim perintahmu…" : "Kirim perintah"}
        </button>
      </div>
      {isBoxFirst && examples}
    </form>
  );
}

// Yang berkasnya belum ada tidak mengisi kotaknya, tetapi mengantar ke tempat mengunggahnya.
function Template({ title, needsUpload, onPick }: MissionTemplate & { onPick: () => void }) {
  const content = (
    <>
      <MissionArt title={title} className="size-12 shrink-0 @2xl:size-17" />
      <span className="text-balance">
        {title}
        {needsUpload && <span className="block text-sm font-semibold text-tinta-2">Unggah dulu di Katalog</span>}
      </span>
    </>
  );
  const look = "bisa-diangkat flex min-h-18 cursor-pointer items-center gap-4 bg-kertas px-4 py-3 text-left leading-snug font-bold shadow-kertas @max-3xs:gap-2.5 @max-3xs:px-3 @2xl:min-h-26 @2xl:gap-5 @2xl:px-5 @2xl:text-lg @2xl:leading-snug";
  return needsUpload ? (
    <Link href="/katalog#perbarui-stok" className={look}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onPick} className={look}>
      {content}
    </button>
  );
}
