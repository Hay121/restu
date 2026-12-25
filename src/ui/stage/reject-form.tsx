"use client";

import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { useDraft } from "@/ui/use-draft";
import { QuickText } from "./quick-text";

const PRICE_REASONS = ["Harganya sudah pas", "Stok menipis", "Pelanggan baru", "Belum bisa sekarang"];
const OTHER_REASONS = ["Belum bisa sekarang", "Isinya kurang tepat"];

type Props = {
  isAboutPrice: boolean;
  canSaveNote: boolean;
  reader: string; // Untuk apa alasannya dibaca AI.
  isSending: boolean;
  draftKey?: string; // Untuk menyimpan ketikannya, lihat useDraft.
  onReject: (reason: { note?: string; saveAsNote?: boolean }) => void;
  onCancel: () => void;
};

// Menolak tidak wajib beralasan.
export function RejectForm({ isAboutPrice, canSaveNote, reader, isSending, draftKey, onReject, onCancel }: Props) {
  const [typed, setTyped] = useDraft(draftKey);
  const note = typed.trim();
  const [isKept, setKept] = useState(false);
  // Formulirnya lebih tinggi daripada tombol yang digantikannya, jadi di layar pendek tombolnya perlu digulung ke dalam layar.
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    buttons.current?.scrollIntoView({ block: "nearest" });
  }, []);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    onReject(note ? { note, saveAsNote: canSaveNote && isKept } : {});
  }

  function cancel() {
    setTyped("");
    onCancel();
  }

  return (
    <form onSubmit={handleSubmit}>
      <QuickText
        label="Alasannya, boleh kosong"
        hint={`${reader} Jangan tulis modal atau margin.`}
        options={isAboutPrice ? PRICE_REASONS : OTHER_REASONS}
        maxLength={200}
        value={typed}
        isFocused
        onChange={setTyped}
      />
      {canSaveNote && (
        <label className={`mt-1 flex min-h-11 items-center gap-3 text-sm ${note ? "cursor-pointer" : "text-tinta-2"}`}>
          <input
            type="checkbox"
            checked={isKept && note !== ""}
            disabled={!note}
            onChange={(event) => setKept(event.target.checked)}
            className="size-5 shrink-0 cursor-[inherit] accent-tinta"
          />
          <span>
            Simpan sebagai Catatan Pemilik
            <span className="block text-xs text-tinta-2">Restu membacanya di semua pekerjaan berikutnya.</span>
          </span>
        </label>
      )}
      <div ref={buttons} className="mt-3 flex scroll-mb-3 flex-wrap gap-2">
        <button
          aria-disabled={isSending}
          className="min-h-11 grow cursor-pointer rounded-m bg-tolak px-4 py-2 font-semibold text-permukaan aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {isSending ? "Menyimpan keputusanmu…" : "Tolak permintaan ini"}
        </button>
        <button type="button" onClick={cancel} className="min-h-11 grow cursor-pointer rounded-m border border-garis-kuat px-4 font-semibold hover:bg-manual-lembut">
          Batal
        </button>
      </div>
    </form>
  );
}
