"use client";

import { useEffect, useRef, type SubmitEvent } from "react";
import { useDraft } from "@/ui/use-draft";
import { QuickText } from "./quick-text";

const PRICE_REASONS = ["Harganya sudah pas", "Belum bisa sekarang"];
const OTHER_REASONS = ["Belum bisa sekarang", "Isinya kurang tepat"];

type Props = {
  isAboutPrice: boolean;
  reader: string; // Untuk apa alasannya dibaca AI.
  isSending: boolean;
  draftKey?: string; // Untuk menyimpan ketikannya, lihat useDraft.
  onReject: (note: string | undefined) => void;
  onCancel: () => void;
};

// Menolak tidak wajib beralasan.
export function RejectForm({ isAboutPrice, reader, isSending, draftKey, onReject, onCancel }: Props) {
  const [note, setNote] = useDraft(draftKey);
  // Formulirnya lebih tinggi daripada tombol yang digantikannya, jadi di layar pendek tombolnya perlu digulung ke dalam layar.
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    buttons.current?.scrollIntoView({ block: "nearest" });
  }, []);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    onReject(note.trim() || undefined);
  }

  function cancel() {
    setNote("");
    onCancel();
  }

  return (
    <form onSubmit={handleSubmit}>
      <QuickText
        label="Alasannya, boleh kosong"
        hint={`${reader} Jangan tulis modal atau margin.`}
        options={isAboutPrice ? PRICE_REASONS : OTHER_REASONS}
        maxLength={200}
        value={note}
        isFocused
        onChange={setNote}
      />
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
