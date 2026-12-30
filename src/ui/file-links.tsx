import { FileSpreadsheet, ReceiptText } from "lucide-react";
import type { MadeFile } from "@/domain/files/files";
import { Unbroken } from "./unbroken";

// Berkas yang dibuat Restu di satu pekerjaan. Kuitansi dibaca di tab baru, sedangkan CSV langsung terunduh. Nama lengkapnya
// tertulis di berkas yang diterima.
export function FileLinks({ files }: { files: MadeFile[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2.5">
      {files.map(({ id, kind, name }) => {
        const isReceipt = kind === "receipt";
        const Icon = isReceipt ? ReceiptText : FileSpreadsheet;
        return (
          <li key={id} className="max-w-full">
            <a href={`/api/files/${id}`} target={isReceipt ? "_blank" : undefined} className="tombol tombol-polos tombol-kecil max-w-full text-left wrap-anywhere">
              <Icon size={20} strokeWidth={2} className="shrink-0" aria-hidden />
              <span className="min-w-0">
                <Unbroken text={isReceipt ? `Buka kuitansi ${name.match(/[A-Z]{3,}-\d+/)?.[0] ?? ""}` : "Unduh rekap (CSV)"} />
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
