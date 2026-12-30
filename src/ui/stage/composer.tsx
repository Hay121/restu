import { Paperclip } from "lucide-react";
import { useRef, type SubmitEvent } from "react";
import { Problem } from "@/ui/problem";
import { NextButton, type NextButtonProps } from "./next-button";

export type ComposerProps = {
  customerName: string;
  problem: string | null;
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  isSending: boolean;
  proof: "unavailable" | "available" | "attached"; // Bukti transfer contoh yang bisa ikut dikirim.
  onProof: (isAttached: boolean) => void;
  next: Pick<NextButtonProps, "ref" | "move" | "onPress">;
};

const LETTERS_PER_ROW = 28; // Untuk peramban yang belum mengenal field-sizing.

// Kotak tulis pelanggan, dan satu tombol di bawahnya. Kotaknya tumbuh mengikuti isinya, jadi contoh pesannya terbaca utuh
// sebelum dikirim.
export function Composer({ customerName, problem, draft, onDraft, onSend, isSending, proof, onProof, next }: ComposerProps) {
  const clip = useRef<HTMLButtonElement>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (draft.trim() !== "" && !isSending) onSend();
  }

  return (
    <form onSubmit={handleSubmit} className="px-2.5 pt-2 pb-2 max-lg:bg-meja max-lg:px-3.5 max-lg:pb-1.5">
      <Problem text={problem} />
      {proof === "attached" && (
        <p className="mb-2 flex min-h-11 flex-wrap items-center gap-x-2 rounded-m bg-salinan px-3.5 text-sm font-semibold">
          <Paperclip size={17} strokeWidth={2} aria-hidden /> <span className="min-w-0 flex-1 basis-32 leading-tight">Bukti transfer contoh terlampir</span>
          <button
            type="button"
            onClick={() => {
              onProof(false);
              clip.current?.focus(); // Tombol ini hilang bersama lampirannya.
            }}
            className="min-h-11 cursor-pointer px-1 font-bold underline decoration-[1.5px] underline-offset-4"
          >
            Lepas
          </button>
        </p>
      )}
      <div className="relative mb-2 flex items-end">
        {proof !== "unavailable" && (
          <button
            ref={clip}
            type="button"
            title="Lampirkan bukti transfer contoh"
            aria-pressed={proof === "attached"}
            onClick={() => onProof(proof === "available")}
            className="absolute left-0.5 grid size-11 cursor-pointer place-items-center rounded-full hover:bg-air aria-pressed:text-tinta-2"
          >
            <Paperclip size={20} strokeWidth={2} aria-hidden /> <span className="sr-only">Lampirkan bukti transfer contoh</span>
          </button>
        )}
        <textarea
          aria-label={`Pesan dari ${customerName}`}
          aria-describedby="catatan-demo"
          placeholder="Tulis pesan"
          rows={Math.min(5, Math.ceil(draft.length / LETTERS_PER_ROW) || 1)}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          className={`field-sizing-content max-h-[min(15rem,40svh)] min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] bg-kertas py-2.5 pr-4 text-[0.9375rem] leading-snug ring-[1.5px] ring-garis-kuat/60 ring-inset placeholder:text-tinta-2 max-lg:text-base max-lg:ring-0 ${proof === "unavailable" ? "pl-4" : "pl-12"}`}
        />
      </div>
      <NextButton {...next} customerName={customerName} isSending={isSending} />
    </form>
  );
}
