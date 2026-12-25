import { FileText } from "lucide-react";
import type { MadeFile } from "@/domain/files/files";

// Berkas yang dibuat Restu di satu pekerjaan. Kuitansi dibaca di tab baru, sedangkan CSV langsung terunduh.
export function FileLinks({ files }: { files: MadeFile[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {files.map(({ id, kind, name }) => {
        const isReceipt = kind === "receipt";
        return (
          <li key={id} className="max-w-full">
            <a
              href={`/api/files/${id}`}
              target={isReceipt ? "_blank" : undefined}
              className="inline-flex min-h-11 items-center gap-2 rounded-m border border-garis-kuat bg-permukaan px-4 py-2 text-sm font-semibold wrap-anywhere hover:bg-manual-lembut"
            >
              <FileText size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
              {isReceipt ? "Buka" : "Unduh"} {name}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
