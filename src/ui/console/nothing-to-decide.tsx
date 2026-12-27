import { CalmDesk } from "@/ui/art/scenes";
import { TextLink } from "./link";
import { EmptyState } from "./page";

// Kotak Restu yang kosong. Bila ada pelanggan yang menunggu pemilik sendiri (awaiting), ia diantar ke sana. Selebihnya kartu
// pertama paling mudah dipancing dari Panggung Demo, kecuali selama dijeda: pesan dari sana tidak dikerjakan.
export const NothingToDecide = ({ isPaused, awaiting }: { isPaused: boolean; awaiting: number }) => (
  <EmptyState text={`Belum ada yang perlu kamu putuskan. Restu sedang ${isPaused ? "dijeda" : "berjaga"}.`} scene={CalmDesk}>
    {awaiting > 0 ? (
      <TextLink href="/percakapan">{`${awaiting} pelanggan menunggumu di Percakapan`}</TextLink>
    ) : (
      !isPaused && <TextLink href="/demo">Coba minta diskon sebagai pelanggan</TextLink>
    )}
  </EmptyState>
);
