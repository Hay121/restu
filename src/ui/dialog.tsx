import { X } from "lucide-react";
import { useId, type ReactNode, type Ref } from "react";

type Props = {
  ref: Ref<HTMLDialogElement>;
  title: string;
  note?: ReactNode; // Di bawah judulnya.
  isWide?: boolean;
  onClose?: () => void;
  children: ReactNode;
};

// Lembar yang naik dari bawah di ponsel, dan tergeletak di tengah di laptop. Dibuka dengan showModal() lewat ref-nya, jadi
// fokus dan tombol Esc diurus peramban. Menyentuh meja di belakangnya juga menutupnya.
export function Dialog({ ref, title, note, isWide = false, onClose, children }: Props) {
  const titleId = useId();
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      aria-labelledby={titleId}
      className={`mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-none overflow-hidden rounded-t-l bg-kertas text-tinta shadow-angkat backdrop:bg-tinta/55 motion-safe:open:animate-laci sm:my-auto sm:max-h-[min(48rem,92dvh)] sm:w-[calc(100vw-2rem)] sm:rounded-none ${isWide ? "sm:max-w-2xl" : "sm:max-w-md"}`}
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-3 border-b-2 border-dashed border-meja py-2.5 pr-2 pl-5">
          <div className="min-w-0 py-1.5">
            <h2 id={titleId} className="text-xl font-extrabold">
              {title}
            </h2>
            {note && <div className="text-sm text-tinta-2">{note}</div>}
          </div>
          <button type="button" aria-label="Tutup" onClick={(event) => event.currentTarget.closest("dialog")?.close()} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-m hover:bg-air">
            <X size={20} strokeWidth={2} aria-hidden />
          </button>
        </header>
        <div className="panel-gulung min-h-0 px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}
