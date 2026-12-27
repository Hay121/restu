"use client";

import { useId, useRef, useState, type SubmitEvent } from "react";
import type { OwnerNote } from "@/domain/notes/owner-notes";
import { Section } from "@/ui/console/page";
import { useSend } from "@/ui/console/use-owner-act";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useDraft } from "@/ui/use-draft";

const EXAMPLES = ["Jangan janjikan kirim di hari Minggu", "Jangan tawarkan cold brew ke luar Bogor"];

type Props = { notes: OwnerNote[]; max: number; maxLength: number; draftKey: string }; // draftKey: lihat useDraft.

// Catatan Pemilik (PRD §5.8). Tiap catatan langsung berlaku, terpisah dari simpanan batas di halaman yang sama.
export function OwnerNotes({ notes, max, maxLength, draftKey }: Props) {
  const id = useId();
  const [text, setText] = useDraft(draftKey);
  const [news, setNews] = useState("");
  const { isSending, problem, setProblem, run } = useAction();
  const statusLine = useRef<HTMLParagraphElement>(null);
  const send = useSend();

  function write(next: string) {
    setText(next);
    setProblem(null);
    setNews("");
  }
  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!text.trim()) return setProblem("Tulis catatannya dulu.");
    if (!(await run(() => send("POST", "owner-notes", { text }, draftKey)))) return;
    setText("");
    setNews("Tersimpan. Restu membacanya mulai langkah berikutnya.");
  }

  async function remove(note: OwnerNote) {
    const refusal = await send("DELETE", "owner-notes", { id: note.id });
    if (refusal !== null) return refusal;
    setNews(`Dihapus: “${note.text}”`);
    statusLine.current?.focus(); // Tombolnya hilang bersama catatannya.
    return null;
  }

  return (
    <Section id="catatan" title="Catatan Pemilik">
      <p className="mt-1">
        Kebiasaan toko yang perlu diingat. Restu membacanya di setiap pekerjaan. Untuk uang, pakai batas di halaman ini, karena catatan tidak bisa mengubahnya.
      </p>
      <form onSubmit={handleSubmit} className="selotip relative mt-6 bg-kertas px-5 pt-6 pb-4 shadow-kertas">
        <label htmlFor={id} className="block font-bold">
          Catatan baru
        </label>
        <textarea
          id={id}
          rows={2}
          maxLength={maxLength}
          value={text}
          readOnly={isSending}
          onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          className="isian mt-1.5 block field-sizing-content max-h-52 min-h-19 w-full resize-none"
        />
        {notes.length === 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button key={example} type="button" onClick={() => !isSending && write(example)} className={`min-h-11 cursor-pointer rounded-m border-[1.5px] px-3.5 py-1.5 text-left text-sm font-bold ${example === text ? "border-tinta bg-tinta text-kertas" : "border-garis-kuat hover:bg-air"}`}>
                {example}
              </button>
            ))}
          </div>
        )}
        <Problem text={problem} />
        <button aria-disabled={isSending} className="tombol tombol-polos tombol-kecil mt-3 @max-sm:w-full">
          {isSending ? "Menyimpan…" : "Simpan catatan"}
        </button>
      </form>
      <p ref={statusLine} tabIndex={-1} role="status" className="mt-3 font-semibold wrap-anywhere empty:mt-0">
        {news}
      </p>
      <p className="mt-3">
        {notes.length === 0 ? "Belum ada catatan." : `${notes.length} dari ${max} catatan.`}
        {notes.length >= max && " Hapus satu dulu untuk menulis yang baru."}
      </p>
      {notes.length > 0 && (
        <ul className="mt-5 grid items-start gap-x-5 gap-y-7 @md:grid-cols-2">
          {notes.map((note) => (
            <NoteSlip key={note.id} note={note} onRemove={() => remove(note)} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function NoteSlip({ note: { text, about }, onRemove }: { note: OwnerNote; onRemove: () => Promise<string | null> }) {
  const { isSending, problem, run } = useAction();
  return (
    <li className="selotip relative flex flex-col bg-kertas px-4 pt-5 pb-1 shadow-kertas odd:-rotate-[0.6deg] even:rotate-[0.5deg]">
      <p className="font-semibold wrap-anywhere">{text}</p>
      {about && <p className="mt-0.5 text-sm text-tinta-2">Alasan menolak “{about}”</p>}
      <button
        type="button"
        aria-disabled={isSending}
        aria-label={`Hapus catatan: ${text}`}
        onClick={() => run(onRemove)}
        className="mt-auto min-h-11 w-fit cursor-pointer text-sm font-bold underline underline-offset-4 hover:decoration-2 aria-disabled:cursor-default aria-disabled:opacity-60"
      >
        Hapus
      </button>
      <Problem text={problem} />
    </li>
  );
}
