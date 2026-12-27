"use client";

import { LoaderCircle, SendHorizontal } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, type RefObject, type SubmitEvent } from "react";
import type { MissionTemplate } from "@/domain/demo/scenarios";
import { MissionArt } from "./mission-art";
import { Problem } from "./problem";
import { useAction } from "./use-action";

const MIN_LETTERS = 5;
const MAX_LETTERS = 300;
const BUSY = "Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.";

type Props = {
  templates: readonly MissionTemplate[];
  isBusy: boolean; // Misi sebelumnya belum selesai.
  text: string;
  onText: (text: string) => void;
  onSend: (text: string) => Promise<string | null>; // null bila diterima, atau kalimat sebabnya bila tidak.
  sendRef?: RefObject<HTMLButtonElement | null>;
  isSlim?: boolean; // Satu baris di dasar meja. Contohnya baru muncul saat kotaknya disentuh.
  isBoxFirst?: boolean; // Dibuka dengan perintah yang sudah tertulis, jadi contohnya di bawah kotaknya.
};

// Perintah tingkat tinggi dari pemilik (PRD §7.5 S6). Templatnya hanya mengisi kotaknya, jadi masih bisa diubah sebelum
// dikirim.
export function MissionBox({ templates, isBusy, text, onText, onSend, sendRef, isSlim = false, isBoxFirst = false }: Props) {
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
  const isReady = !isBusy && !isSending && text.trim().length >= MIN_LETTERS;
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
  const examples = isOnShow && (
    <div className={look.templates}>
      {templates.map((template) => (
        <Template
          key={template.title}
          {...template}
          look={look}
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
    <form ref={form} onSubmit={handleSubmit} className={look.form}>
      <label htmlFor={id} className={look.label}>
        Perintah untuk Restu
      </label>
      {!isBoxFirst && examples}
      {isBusy && !isSlim && reason}
      {isSlim && <Problem text={problem} />}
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
        {!isSlim && <Problem text={problem} />}
        <button ref={sendRef} aria-disabled={isSending || isBusy} aria-describedby={isBusy ? `${id}-sebab` : undefined} className={`${look.send} ${isReady ? look.ready : ""} ${isResting ? "hidden" : ""}`}>
          {isSlim && (isSending ? <LoaderCircle {...ICON} className="motion-safe:animate-spin @min-[26rem]:hidden" /> : <SendHorizontal {...ICON} className="@min-[26rem]:hidden" />)}
          <span className={look.words}>{isSending ? "Mengirim perintahmu…" : "Kirim perintah"}</span>
        </button>
      </div>
      {isBoxFirst && examples}
    </form>
  );
}

// Yang berkasnya belum ada tidak mengisi kotaknya, tetapi mengantar ke tempat mengunggahnya.
function Template({ title, needsUpload, look, onPick }: MissionTemplate & { look: typeof SLIM; onPick: () => void }) {
  const content = (
    <>
      <MissionArt title={title} className={look.art} />
      <span className="text-balance">
        {title}
        {needsUpload && <span className="block text-sm font-semibold text-tinta-2">Unggah dulu di Katalog</span>}
      </span>
    </>
  );
  const keepFocus = (event: React.MouseEvent) => event.preventDefault(); // Fokusnya tetap di kotaknya, supaya contohnya tidak keburu hilang.
  return needsUpload ? (
    <Link href="/katalog#perbarui-stok" onMouseDown={keepFocus} className={look.template}>
      {content}
    </Link>
  ) : (
    <button type="button" onMouseDown={keepFocus} onClick={onPick} className={look.template}>
      {content}
    </button>
  );
}

const ICON = { size: 21, strokeWidth: 2.1, "aria-hidden": true };

// Di meja yang sempit tombolnya cukup ikonnya, supaya perintahnya bisa dibaca ulang sebelum dikirim.
const SLIM = {
  form: "group/perintah relative",
  label: "sr-only",
  templates: "invisible absolute inset-x-0 bottom-full z-20 mb-2 grid grid-cols-1 bg-kertas py-1.5 shadow-angkat group-focus-within/perintah:visible",
  template: "flex min-h-12 cursor-pointer items-center gap-3 px-4 py-1 text-left text-sm font-bold hover:bg-air",
  art: "size-9 shrink-0",
  paper: "flex flex-wrap bg-kertas shadow-kertas",
  reason: "flex min-h-13 w-full items-center px-4 py-1.5 text-sm leading-snug text-tinta-2",
  input: "max-h-32 min-h-13 flex-1 px-4 py-3.5 outline-offset-[-3px]",
  send: "grid min-h-13 min-w-14 shrink-0 cursor-pointer place-items-center border-l-2 border-dashed border-meja px-4 font-bold not-aria-disabled:hover:bg-air aria-disabled:cursor-default aria-disabled:text-tinta-2 motion-safe:transition-colors",
  ready: "bg-tinta text-kertas not-aria-disabled:hover:bg-tinta-2",
  words: "@max-[26rem]:sr-only",
};

// Kertas bergaris seperti buku tulis. Tinggi barisnya sama dengan jarak garisnya.
const WIDE: typeof SLIM = {
  form: "grid grid-cols-1 gap-y-4",
  label: "block text-xl font-extrabold",
  templates: "grid grid-cols-1 gap-3 @2xl:grid-cols-3 @2xl:gap-4",
  template: "bisa-diangkat flex min-h-18 cursor-pointer items-center gap-4 bg-kertas px-4 py-3 text-left leading-snug font-bold shadow-kertas @max-3xs:gap-2.5 @max-3xs:px-3 @2xl:min-h-26 @2xl:gap-5 @2xl:px-5 @2xl:text-lg @2xl:leading-snug",
  art: "size-12 shrink-0 @2xl:size-17",
  paper: "min-w-0 bg-kertas px-5 pt-4 pb-5 shadow-kertas",
  reason: "font-semibold",
  input: "max-h-64 min-h-24 bg-[repeating-linear-gradient(transparent_0_calc(2rem-1.5px),var(--color-garis)_calc(2rem-1.5px)_2rem)] bg-local text-lg leading-8 outline-offset-4",
  send: "tombol mt-5 w-full @2xl:ml-auto @2xl:flex @2xl:w-auto",
  ready: "",
  words: "",
};
