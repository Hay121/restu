"use client";

import { useId, useLayoutEffect, useRef, type RefObject, type SubmitEvent } from "react";
import type { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { MissionArt } from "./mission-art";
import { Problem } from "./problem";
import { useAction } from "./use-action";

const MIN_LETTERS = 5;
const MAX_LETTERS = 300;
const BUSY = "Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.";

type Props = {
  templates: typeof MISSION_TEMPLATES;
  isBusy: boolean; // Misi sebelumnya belum selesai.
  text: string;
  onText: (text: string) => void;
  onSend: (text: string) => Promise<string | null>; // null bila diterima, atau kalimat sebabnya bila tidak.
  sendRef?: RefObject<HTMLButtonElement | null>;
  isSlim?: boolean; // Satu baris di dasar meja. Contohnya baru muncul saat kotaknya disentuh.
};

// Perintah tingkat tinggi dari pemilik (PRD §7.5 S6). Templatnya hanya mengisi kotaknya, jadi masih bisa diubah sebelum
// dikirim.
export function MissionBox({ templates, isBusy, text, onText, onSend, sendRef, isSlim = false }: Props) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const reasonLine = useRef<HTMLParagraphElement>(null);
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

  const isOnShow = !isBusy && (!isSlim || text === ""); // Contohnya.
  const isResting = isSlim && isBusy && text === ""; // Tempatnya untuk sebabnya saja. Yang sudah diketik tidak pernah hilang.
  const look = isSlim ? SLIM : WIDE;
  // Kotaknya hilang bersama fokusnya, jadi fokusnya pindah ke sebabnya, bukan jatuh ke awal halaman.
  useLayoutEffect(() => {
    if (isResting && form.current?.contains(document.activeElement)) reasonLine.current?.focus({ preventScroll: true });
  }, [isResting]);
  const reason = (
    <p ref={reasonLine} tabIndex={-1} id={`${id}-sebab`} className={look.reason}>
      {BUSY}
    </p>
  );
  return (
    <form ref={form} onSubmit={handleSubmit} className="group/perintah relative">
      <label htmlFor={id} className={look.label}>
        Perintah untuk Restu
      </label>
      {isOnShow && (
        <div className={look.templates}>
          {templates.map(({ title, text: command }) => (
            <button
              key={title}
              type="button"
              onMouseDown={(event) => event.preventDefault()} // Fokusnya tetap di kotaknya, supaya contohnya tidak keburu hilang.
              onClick={() => {
                if (isSending) return;
                write(command);
                input.current?.focus();
              }}
              className={look.template}
            >
              <MissionArt title={title} className={look.art} />
              <span className="text-balance">{title}</span>
            </button>
          ))}
        </div>
      )}
      <Problem text={problem} />
      {isBusy && !isSlim && reason}
      <div className={look.paper}>
        {isBusy && isSlim && reason}
        <textarea
          id={id}
          ref={input}
          rows={isSlim ? 1 : 3}
          maxLength={MAX_LETTERS}
          value={text}
          placeholder={isOnShow && !isSlim ? "Atau tulis perintahmu sendiri di sini" : "Tulis perintahmu"}
          readOnly={isSending}
          onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          className={`field-sizing-content w-full min-w-0 resize-none placeholder:text-tinta-2 ${look.input} ${isResting ? "hidden" : "block"}`}
        />
        <button ref={sendRef} aria-disabled={isSending || isBusy} aria-describedby={isBusy ? `${id}-sebab` : undefined} className={`${look.send} ${isResting ? "hidden" : ""}`}>
          {isSending ? "Mengirim perintahmu…" : "Kirim perintah"}
        </button>
      </div>
    </form>
  );
}

const SLIM = {
  label: "sr-only",
  templates: "invisible absolute inset-x-0 bottom-full z-20 mb-2 grid grid-cols-1 bg-kertas py-1.5 shadow-angkat group-focus-within/perintah:visible",
  template: "flex min-h-12 cursor-pointer items-center gap-3 px-4 py-1 text-left text-sm font-bold hover:bg-air",
  art: "size-9 shrink-0",
  paper: "flex flex-wrap bg-kertas shadow-kertas",
  reason: "flex min-h-13 w-full items-center px-4 py-1.5 text-sm leading-snug text-tinta-2",
  input: "max-h-32 min-h-13 flex-1 px-4 py-3.5 outline-offset-[-3px]",
  send: "min-h-13 max-w-[45%] shrink-0 cursor-pointer border-l-2 border-dashed border-meja px-4 font-bold hover:bg-air aria-disabled:cursor-default aria-disabled:text-tinta-2 aria-disabled:hover:bg-transparent",
};

// Kertas bergaris seperti buku tulis. Tinggi barisnya sama dengan jarak garisnya.
const WIDE = {
  label: "block text-xl font-extrabold",
  templates: "mt-3 mb-5 grid grid-cols-1 gap-3 @2xl:grid-cols-3 @2xl:gap-4",
  template: "bisa-diangkat flex min-h-18 cursor-pointer items-center gap-4 bg-kertas px-4 py-3 text-left leading-snug font-bold shadow-kertas @max-3xs:gap-2.5 @max-3xs:px-3 @2xl:min-h-26 @2xl:gap-5 @2xl:px-5 @2xl:text-lg @2xl:leading-snug",
  art: "size-12 shrink-0 @2xl:size-17",
  paper: "bg-kertas px-5 pt-4 pb-5 shadow-kertas",
  reason: "mt-1 mb-3 font-semibold",
  input: "max-h-64 min-h-24 bg-[repeating-linear-gradient(transparent_0_calc(2rem-1.5px),var(--color-garis)_calc(2rem-1.5px)_2rem)] bg-local text-lg leading-8 outline-offset-4",
  send: "tombol mt-5 w-full @2xl:ml-auto @2xl:flex @2xl:w-auto",
};
