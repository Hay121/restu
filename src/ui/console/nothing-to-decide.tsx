import { CalmDesk } from "@/ui/art/scenes";
import { TextLink } from "./link";
import { EmptyState } from "./page";

// Kotak Restu yang kosong. Di toko contoh, kartu pertama paling mudah dipancing dari Panggung Demo. Selama dijeda, pesan dari
// sana tidak dikerjakan.
export const NothingToDecide = ({ isPaused }: { isPaused: boolean }) => (
  <EmptyState text={`Belum ada yang perlu kamu putuskan. Restu sedang ${isPaused ? "dijeda" : "berjaga"}.`} scene={CalmDesk}>
    {!isPaused && <TextLink href="/demo">Coba minta diskon sebagai pelanggan</TextLink>}
  </EmptyState>
);
