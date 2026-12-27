import { LoaderCircle, Paperclip, SendHorizontal } from "lucide-react";
import { useRef, type RefObject, type SubmitEvent } from "react";
import { Problem } from "@/ui/problem";

export type ComposerProps = {
  customerName: string;
  problem: string | null;
  sendRef: RefObject<HTMLButtonElement | null>;
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  isSending: boolean;
  proof: "unavailable" | "available" | "attached"; // Bukti transfer contoh yang bisa ikut dikirim.
  onProof: (isAttached: boolean) => void;
};

const LETTERS_PER_ROW = 28; // Untuk peramban yang belum mengenal field-sizing.

// Kotak tulis pelanggan. Tumbuh mengikuti isinya, jadi teks dari Panduan terbaca utuh sebelum dikirim.
export function Composer({ customerName, problem, sendRef, draft, onDraft, onSend, isSending, proof, onProof }: ComposerProps) {
  const isReady = draft.trim() !== "" && !isSending;
  const clip = useRef<HTMLButtonElement>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (isReady) onSend();
  }

  return (
    <form onSubmit={handleSubmit} className="px-2.5 pt-2 pb-2.5 max-lg:col-span-full max-lg:row-start-5 max-lg:bg-meja max-lg:px-3.5 max-lg:@xs:row-start-4">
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
      <div className="flex items-end gap-2">
        <div className="relative flex min-w-0 flex-1 items-end">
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
        <button
          ref={sendRef}
          aria-disabled={!isReady}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-tinta text-kertas ring-kertas/70 not-aria-disabled:ring-4 aria-disabled:cursor-default aria-disabled:opacity-50 motion-safe:transition-[opacity,box-shadow,scale] motion-safe:not-aria-disabled:hover:scale-105 lg:ring-meja/45"
        >
          {isSending ? <LoaderCircle size={20} strokeWidth={2} className="motion-safe:animate-spin" aria-hidden /> : <SendHorizontal size={20} strokeWidth={2} aria-hidden />}
          <span className="sr-only">{isSending ? "Mengirim" : "Kirim"}</span>
        </button>
      </div>
    </form>
  );
}
