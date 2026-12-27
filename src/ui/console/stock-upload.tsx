"use client";

import { Check, Download, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { UploadedStock } from "@/domain/files/stock-file";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useDraft } from "@/ui/use-draft";
import { DropZone, type SheetRow } from "./drop-zone";
import { ConsoleLink } from "./link";

type Props = {
  storeSlug: string; // Kunci ketikan di kotak misi, lihat useDraft.
  command: string; // Perintah misi yang memakai berkasnya.
  sample?: SheetRow[]; // Barang yang ditulis di contoh lembarnya.
  className?: string;
};

// Unggahan CSV stok (PRD §7.5 S9). Di sini berkasnya baru disimpan. Yang mengubah stoknya misi, sesudah kartunya direstui.
export function StockUpload({ storeSlug, command, sample = [], className = "" }: Props) {
  const { isSending, problem, run } = useAction();
  const [saved, setSaved] = useState<UploadedStock | null>(null);
  const [, writeCommand] = useDraft(storeSlug);

  async function send(file: File | undefined) {
    if (!file || isSending) return;
    setSaved(null);
    await run(async () => {
      const { answer, refusal } = await upload(file);
      setSaved(answer);
      return refusal;
    });
  }

  return (
    <section id="perbarui-stok" className={`@container min-w-0 bg-kertas p-5 shadow-kertas @max-3xs:px-3 ${className}`}>
      {/* Di tempat yang lebar, tempat menaruh berkasnya di sebelah penjelasannya. */}
      <div className="grid grid-cols-1 @3xl:grid-cols-2 @3xl:items-start @3xl:gap-x-10">
        <div>
          <h2 className="text-xl font-extrabold">Perbarui stok dari berkas</h2>
          <p className="mt-1.5 text-sm">
            Unggah CSV dengan kolom sku dan stok. Hitung semua barang di rak, kecuali yang sudah dibayar dan tinggal menunggu kurir. Stoknya baru berubah sesudah
            kamu merestuinya.
          </p>
        </div>
        <DropZone
          sample={sample}
          isSending={isSending}
          isFilled={saved !== null && saved.changes > 0}
          onFile={send}
          className="mt-4 @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1 @3xl:mt-0"
        />
        <a
          href="/api/files/example"
          download
          className="mt-2 inline-flex min-h-11 items-center gap-2 justify-self-start font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]"
        >
          <Download size={19} strokeWidth={2} className="shrink-0" aria-hidden /> Unduh contohnya
        </a>
      </div>
      <Problem text={problem} />
      <div role="status">{saved && <UploadResult saved={saved} onContinue={() => writeCommand(command)} />}</div>
    </section>
  );
}

export function UploadResult({ saved: { name, changes, skipped }, onContinue }: { saved: UploadedStock; onContinue: () => void }) {
  const isUseless = changes === 0 && skipped.length > 0; // Tersimpan, tetapi tidak ada yang bisa dipakai.
  const Icon = isUseless ? TriangleAlert : Check;
  const file = <strong className="font-bold wrap-anywhere">{name}</strong>;
  return (
    <div className="mt-2 border-t-[1.5px] border-garis pt-4 motion-safe:animate-cetak">
      <p className="flex items-start gap-2">
        <Icon size={20} strokeWidth={isUseless ? 2.1 : 2.6} className="mt-0.5 shrink-0" aria-hidden />
        {isUseless ? (
          <span>Tidak ada stok yang bisa diperbarui dari {file}.</span>
        ) : (
          <span>
            {file} tersimpan. {changes > 0 ? `${changes} barang siap diperbarui.` : "Tidak ada stok yang perlu diperbarui."}
          </span>
        )}
      </p>
      {skipped.length > 0 && (
        <div className="mt-2 pl-7 text-sm">
          <p>Yang dilewati:</p>
          <ul className="mt-1 grid gap-1 text-tinta-2">
            {skipped.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      {changes > 0 && (
        <ConsoleLink href="/misi" onClick={onContinue} className="tombol mt-3 w-full">
          Lanjut ke Misi
        </ConsoleLink>
      )}
    </div>
  );
}

async function upload(file: File): Promise<{ answer: UploadedStock | null; refusal: string | null }> {
  try {
    const response = await fetch("/api/files", { method: "POST", headers: { "x-file-name": encodeURIComponent(file.name) }, body: file });
    const answer = await response.json();
    return response.ok ? { answer, refusal: null } : { answer: null, refusal: answer.error };
  } catch {
    return { answer: null, refusal: "Belum terunggah. Periksa sambunganmu, lalu coba lagi." };
  }
}
