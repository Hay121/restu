import { FileUp } from "lucide-react";
import { useState, type ChangeEvent, type DragEvent } from "react";

export type SheetRow = { sku: string; stock: number };

type Props = {
  sample: SheetRow[]; // Isi gambar lembarnya.
  isSending: boolean;
  isFilled: boolean; // Berkasnya sudah tersimpan, jadi yang ditonjolkan langkah berikutnya, bukan tombol ini.
  onFile: (file: File | undefined) => Promise<void>;
  className?: string;
};

// Tempat menaruh berkas CSV: diseret dari laptop, atau dipilih lewat tombolnya. Seluruh kotaknya label untuk isian berkasnya.
export function DropZone({ sample, isSending, isFilled, onFile, className = "" }: Props) {
  const [isOver, setOver] = useState(false); // Ada berkas yang sedang diseret di atasnya.

  async function handleChoice({ currentTarget: input }: ChangeEvent<HTMLInputElement>) {
    await onFile(input.files?.[0]);
    input.value = ""; // Supaya berkas yang sama bisa dipilih lagi sesudah diperbaiki.
  }

  function handleDragOver(event: DragEvent) {
    event.preventDefault(); // Tanpa ini peramban menolak berkasnya, lalu membukanya sebagai halaman.
    setOver(true);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    void onFile(event.dataTransfer.files[0]);
  }

  return (
    <label
      onDragOver={handleDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
      className={`flex cursor-pointer flex-wrap items-center justify-center gap-x-6 gap-y-3 rounded-m border-2 border-dashed p-4 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-tinta ${isOver ? "border-tinta bg-kertas *:pointer-events-none" : "border-garis-kuat bg-air"} ${className}`}
    >
      <Sheet rows={sample} isLifted={isOver || isSending} />
      <span className="grid justify-items-center gap-2 text-center">
        <span className="font-bold pointer-coarse:hidden">{isOver ? "Lepaskan di sini" : "Taruh di sini, atau"}</span>
        <span className={`tombol ${isFilled ? "tombol-polos" : ""}`}>
          <FileUp size={20} strokeWidth={2} className="shrink-0" aria-hidden />
          {isSending ? "Mengunggah…" : isFilled ? "Pilih berkas lain" : "Pilih berkas CSV"}
        </span>
      </span>
      <input type="file" accept=".csv,text/csv" onChange={handleChoice} className="sr-only" />
    </label>
  );
}

// Lembar CSV seperti yang diharapkan, dengan SKU barang tokonya sendiri. Hiasan: kolomnya sudah disebut di kalimatnya.
const Sheet = ({ rows, isLifted }: { rows: SheetRow[]; isLifted: boolean }) =>
  rows.length > 0 && (
    <span
      aria-hidden
      className={`grid grid-cols-[auto_auto] bg-kertas text-sm tabular-nums shadow-kertas motion-safe:transition-transform motion-safe:duration-200 *:border-garis *:px-2.5 *:py-1 *:not-nth-last-[-n+2]:border-b-[1.5px] *:odd:border-r-[1.5px] ${isLifted ? "-translate-y-1.5 -rotate-3 shadow-angkat" : "-rotate-1"}`}
    >
      <b>sku</b>
      <b>stok</b>
      {rows.flatMap(({ sku, stock }) => [
        <span key={sku}>{sku}</span>,
        <span key={`${sku} stok`} className="text-right">
          {stock}
        </span>,
      ])}
    </span>
  );
