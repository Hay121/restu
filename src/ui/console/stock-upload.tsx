"use client";

import { Download, FileUp } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import type { UploadedStock } from "@/domain/files/stock-file";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useDraft } from "@/ui/use-draft";
import { ConsoleLink } from "./link";

type Props = {
  storeSlug: string; // Kunci ketikan di kotak misi, lihat useDraft.
  command: string; // Perintah misi yang memakai berkasnya.
};

const BUTTON = "inline-flex min-h-11 items-center gap-2 rounded-m px-4 py-2 font-semibold @max-3xs:px-2";

// Unggahan CSV stok (PRD §7.5 S9). Di sini berkasnya baru disimpan. Yang mengubah stoknya misi, sesudah kartunya direstui.
export function StockUpload({ storeSlug, command }: Props) {
  const { isSending, problem, run } = useAction();
  const [saved, setSaved] = useState<UploadedStock | null>(null);
  const [, writeCommand] = useDraft(storeSlug);

  async function handleChoice({ currentTarget: input }: ChangeEvent<HTMLInputElement>) {
    const file = input.files?.[0];
    if (!file || isSending) return;
    setSaved(null);
    await run(async () => {
      const { answer, refusal } = await upload(file);
      setSaved(answer);
      return refusal;
    });
    input.value = ""; // Supaya berkas yang sama bisa dipilih lagi sesudah diperbaiki.
  }

  return (
    <section id="perbarui-stok" className="mt-8 rounded-m border border-garis bg-permukaan p-4 @max-3xs:px-2">
      <h2 className="text-lg font-bold">Perbarui stok dari berkas</h2>
      <p className="mt-1 max-w-xl text-tinta-2">
        Unggah CSV dengan kolom sku dan stok. Hitung semua barang di rak, kecuali yang sudah dibayar dan tinggal menunggu kurir. Stoknya baru berubah sesudah kamu
        merestuinya.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className={`${BUTTON} cursor-pointer bg-tinta text-kertas has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-tinta`}>
          <FileUp size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
          {isSending ? "Mengunggah…" : "Pilih berkas CSV"}
          <input type="file" accept=".csv,text/csv" onChange={handleChoice} className="sr-only" />
        </label>
        <a href="/api/files/example" download className={`${BUTTON} border border-garis-kuat hover:bg-manual-lembut`}>
          <Download size={20} strokeWidth={1.75} className="shrink-0" aria-hidden /> Unduh contohnya
        </a>
      </div>
      <Problem text={problem} />
      <div role="status">{saved && <UploadResult saved={saved} onContinue={() => writeCommand(command)} />}</div>
    </section>
  );
}

export const UploadResult = ({ saved: { name, changes, skipped }, onContinue }: { saved: UploadedStock; onContinue: () => void }) => (
  <div className="mt-3 border-t border-garis pt-3">
    <p>
      <span className="font-semibold wrap-anywhere">{name}</span> tersimpan. {changes > 0 ? `${changes} barang siap diperbarui.` : "Tidak ada stok yang perlu diperbarui."}
    </p>
    {skipped.length > 0 && (
      <ul className="mt-1 text-sm text-tinta-2">
        {skipped.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    )}
    {changes > 0 && (
      <ConsoleLink href="/misi" onClick={onContinue} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Lanjut ke Misi
      </ConsoleLink>
    )}
  </div>
);

async function upload(file: File): Promise<{ answer: UploadedStock | null; refusal: string | null }> {
  try {
    const response = await fetch("/api/files", { method: "POST", headers: { "x-file-name": encodeURIComponent(file.name) }, body: file });
    const answer = await response.json();
    return response.ok ? { answer, refusal: null } : { answer: null, refusal: answer.error };
  } catch {
    return { answer: null, refusal: "Belum terunggah. Periksa sambunganmu, lalu coba lagi." };
  }
}
