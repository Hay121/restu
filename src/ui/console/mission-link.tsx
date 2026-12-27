"use client";

import { useDraft } from "@/ui/use-draft";
import { ConsoleLink } from "./link";

type Props = {
  storeSlug: string; // Kunci ketikan di kotak misi, lihat useDraft.
  command: string;
  children: React.ReactNode;
};

// Menuju kotak perintah di Misi dengan perintahnya sudah tertulis. Yang mengirimnya tetap pemilik.
export function MissionLink({ storeSlug, command, children }: Props) {
  const [, writeCommand] = useDraft(storeSlug);
  return (
    <ConsoleLink href="/misi" onClick={() => writeCommand(command)} className="tombol tombol-polos tombol-kecil">
      {children}
    </ConsoleLink>
  );
}
