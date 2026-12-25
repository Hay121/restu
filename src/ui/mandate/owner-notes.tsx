"use client";

import { useId, useRef, useState, type SubmitEvent } from "react";
import type { OwnerNote } from "@/domain/notes/owner-notes";
import { useSend } from "@/ui/console/use-owner-act";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useDraft } from "@/ui/use-draft";

type Props = { notes: OwnerNote[]; max: number; maxLength: number; draftKey: string }; // draftKey: lihat useDraft.

// Catatan Pemilik (PRD §5.8). Tiap catatan langsung berlaku, terpisah dari simpanan batas di halaman yang sama.
export function OwnerNotes({ notes, max, maxLength, draftKey }: Props) {
  const id = useId();
  const [text, setText] = useDraft(draftKey);
  const [news, setNews] = useState("");
  const { isSending, problem, setProblem, run } = useAction();
  const statusLine = useRef<HTMLParagraphElement>(null);
  const send = useSend();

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
    <section aria-labelledby="catatan">
      <h2 id="catatan" className="text-xl font-bold">
        Catatan Pemilik
      </h2>
      <p className="mt-1 text-tinta-2">
        Kebiasaan toko yang perlu diingat, misalnya “Jangan janjikan kirim di hari Minggu”. Restu membacanya di setiap pekerjaan. Untuk uang, pakai batas di halaman ini, karena catatan tidak bisa
        mengubahnya.
      </p>
      <form onSubmit={handleSubmit} className="mt-3">
        <label htmlFor={id} className="block text-sm font-semibold">
          Catatan baru
        </label>
        <textarea
          id={id}
          rows={2}
          maxLength={maxLength}
          value={text}
          readOnly={isSending}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
            setNews("");
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          className="mt-1 block field-sizing-content max-h-52 min-h-16 w-full resize-none rounded-m border border-garis-kuat bg-permukaan px-3 py-2"
        />
        <Problem text={problem} />
        <button
          aria-disabled={isSending}
          className="mt-2 min-h-11 w-full cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-4 font-semibold hover:bg-manual-lembut aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {isSending ? "Menyimpan…" : "Simpan catatan"}
        </button>
      </form>
      <p ref={statusLine} tabIndex={-1} role="status" className="mt-2 text-sm font-semibold wrap-anywhere">
        {news}
      </p>
      {notes.length === 0 ? (
        <p className="mt-2 text-sm text-tinta-2">Belum ada catatan.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-tinta-2">
            {notes.length} dari {max} catatan.{notes.length >= max && " Hapus satu dulu untuk menulis yang baru."}
          </p>
          <ul className="mt-2">
            {notes.map((note) => (
              <NoteRow key={note.id} note={note} onRemove={() => remove(note)} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function NoteRow({ note: { text, about }, onRemove }: { note: OwnerNote; onRemove: () => Promise<string | null> }) {
  const { isSending, problem, run } = useAction();
  return (
    <li className="border-t border-garis py-1">
      <div className="flex items-start gap-3">
        <div className="min-w-0 grow py-2.5">
          <p className="wrap-anywhere">{text}</p>
          {about && <p className="text-sm text-tinta-2">Alasan menolak “{about}”</p>}
        </div>
        <button
          type="button"
          aria-disabled={isSending}
          aria-label={`Hapus catatan: ${text}`}
          onClick={() => run(onRemove)}
          className="min-h-11 shrink-0 cursor-pointer text-sm font-semibold underline underline-offset-4 aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          Hapus
        </button>
      </div>
      <Problem text={problem} />
    </li>
  );
}
