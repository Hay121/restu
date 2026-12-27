import { CalmDesk } from "@/ui/art/scenes";
import { calmLine } from "./greeting-text";
import { TextLink } from "./link";
import { EmptyState } from "./page";

// Kotak Restu yang kosong. Di toko contoh, kartu pertama paling mudah dipancing dari Panggung Demo.
export const NothingToDecide = ({ isPaused }: { isPaused: boolean }) => (
  <EmptyState text={calmLine(isPaused)} scene={CalmDesk}>
    <TextLink href="/demo">Coba minta diskon sebagai pelanggan</TextLink>
  </EmptyState>
);
