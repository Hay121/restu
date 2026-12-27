import { CircleCheck } from "lucide-react";
import type { RefObject } from "react";
import { TextLink } from "@/ui/console/link";
import { Problem } from "@/ui/problem";

type Props = {
  changes: string[]; // Kosong bila tidak ada yang perlu disimpan.
  isJustSaved: boolean;
  nextVersion: number;
  isSending: boolean;
  problem: string | null;
  statusLine: RefObject<HTMLParagraphElement | null>;
  saveButton: RefObject<HTMLButtonElement | null>;
  onDiscard: () => void;
  onSave: () => void;
};
const SHOWN = 2; // Selebihnya dihitung saja, supaya bilahnya tidak menutupi yang sedang diatur.

// Muncul begitu ada yang diubah. Tempat kalimatnya selalu ada, supaya pembaca layar membacakan isinya.
export function SaveBar({ changes, isJustSaved, nextVersion, isSending, problem, statusLine, saveButton, onDiscard, onSave }: Props) {
  const isChanged = changes.length > 0;
  const status = isChanged ? "Belum berlaku sebelum disimpan." : isJustSaved ? "Tersimpan dan berlaku." : "";
  return (
    <div data-bilah-simpan={status ? "" : undefined} className={`sticky bottom-(--dasar-lekat) z-20 -mx-4 sm:-mx-5 lg:-mx-9 ${status ? "mt-12 border-t-[3px] border-tinta bg-kertas px-4 pt-2.5 pb-2 shadow-angkat sm:px-5 lg:px-9" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className={`min-w-0 grow ${isChanged ? "basis-60" : ""}`}>
          <p ref={statusLine} tabIndex={-1} role="status" className="flex items-center gap-2 font-extrabold">
            {!isChanged && status && <CircleCheck size={20} strokeWidth={2} aria-hidden className="shrink-0" />}
            {status}
          </p>
          {isChanged && (
            <p className="text-sm text-tinta-2">
              {changes.slice(0, SHOWN).join(". ")}.{changes.length > SHOWN && ` Dan ${changes.length - SHOWN} lagi.`}
            </p>
          )}
        </div>
        {isChanged && (
          <div className="flex gap-2.5 max-sm:w-full">
            <button type="button" onClick={onDiscard} className="tombol tombol-polos tombol-kecil">
              Batalkan
            </button>
            <button ref={saveButton} type="button" aria-disabled={isSending} onClick={onSave} className="tombol tombol-kecil max-sm:grow">
              {isSending ? "Menyimpan…" : `Simpan sebagai versi ${nextVersion}`}
            </button>
          </div>
        )}
        {!isChanged && status && (
          <TextLink href="/demo">
            <span>
              Coba<span className="max-sm:sr-only"> di Panggung Demo</span>
            </span>
          </TextLink>
        )}
      </div>
      <Problem text={problem} />
    </div>
  );
}
