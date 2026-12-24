import { TextLink } from "./link";
import { EmptyState } from "./page";

// Kalimatnya dari PRD §7.7. Di toko contoh, kartu pertama paling mudah dipancing dari Panggung Demo.
export const NothingToDecide = ({ isPaused }: { isPaused: boolean }) => (
  <EmptyState text={`Belum ada yang perlu kamu putuskan. ${isPaused ? "Restu sedang dijeda." : "Restu sedang berjaga."}`}>
    <TextLink href="/demo">Coba minta diskon sebagai pelanggan</TextLink>
  </EmptyState>
);
