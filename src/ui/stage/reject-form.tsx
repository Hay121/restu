"use client";

import { useId, useState, type SubmitEvent } from "react";

const PRICE_REASONS = ["Harganya sudah pas", "Belum bisa sekarang"];
const OTHER_REASONS = ["Belum bisa sekarang", "Isinya kurang tepat"];

type Props = {
  isAboutPrice: boolean;
  isSending: boolean;
  onReject: (note: string | undefined) => void;
  onCancel: () => void;
};

// Menolak tidak wajib beralasan. Alasan cepat hanya mengisi kotaknya, jadi masih bisa diubah sebelum dikirim.
export function RejectForm({ isAboutPrice, isSending, onReject, onCancel }: Props) {
  const [note, setNote] = useState("");
  const id = useId();

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    onReject(note.trim() || undefined);
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={id} className="text-sm font-semibold">
        Alasannya, boleh kosong
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {(isAboutPrice ? PRICE_REASONS : OTHER_REASONS).map((text, index) => (
          <button
            key={text}
            type="button"
            autoFocus={index === 0}
            onClick={() => setNote(text)}
            className="min-h-11 cursor-pointer rounded-m border border-garis-kuat px-3 text-sm hover:bg-manual-lembut"
          >
            {text}
          </button>
        ))}
      </div>
      <input
        id={id}
        type="text"
        autoComplete="off"
        maxLength={200}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        aria-describedby={`${id}-pembaca`}
        className="mt-2 min-h-11 w-full rounded-m border border-garis-kuat bg-permukaan px-3"
      />
      <p id={`${id}-pembaca`} className="mt-1 text-xs text-tinta-2">
        Dibaca AI untuk membalas pelanggan. Jangan tulis modal atau margin.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          aria-disabled={isSending}
          className="min-h-11 grow cursor-pointer rounded-m bg-tolak px-4 py-2 font-semibold text-permukaan aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {isSending ? "Menyimpan keputusanmu…" : "Tolak permintaan ini"}
        </button>
        <button type="button" onClick={onCancel} className="min-h-11 grow cursor-pointer rounded-m border border-garis-kuat px-4 font-semibold hover:bg-manual-lembut">
          Batal
        </button>
      </div>
    </form>
  );
}
