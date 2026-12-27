"use client";

import { useDraft } from "@/ui/use-draft";
import { ConsoleLink, TEXT_LINK } from "./link";

type Props = {
  storeSlug: string; // Kunci ketikan di kotak misi, lihat useDraft.
  command: string;
  isText?: boolean; // Sebagai tautan di dalam kalimat, bukan tombol.
  children: React.ReactNode;
};

// Menuju kotak perintah di Misi dengan perintahnya sudah tertulis. Yang mengirimnya tetap pemilik.
export function MissionLink({ storeSlug, command, isText = false, children }: Props) {
  const [, writeCommand] = useDraft(storeSlug);
  return (
    <ConsoleLink href="/misi" onClick={() => writeCommand(command)} className={isText ? TEXT_LINK : "tombol tombol-polos tombol-kecil"}>
      {children}
    </ConsoleLink>
  );
}
