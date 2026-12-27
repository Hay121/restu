import { useState } from "react";

const LINE_MS = 140;

// Baris yang menyusul tercetak satu per satu, walau datangnya bersamaan. Yang sudah ada saat Jejaknya dibuka langsung
// tampil. Hasilnya jeda tiap baris baru dalam milidetik, menurut id-nya.
export function usePrinting(ids: string[], isLoading = false): Record<string, number> {
  const [printed, setPrinted] = useState<{ ids: string[]; isLoading: boolean; delays: Record<string, number> }>({ ids, isLoading, delays: {} });
  if (printed.isLoading === isLoading && printed.ids.join() === ids.join()) return printed.delays;
  const added = printed.isLoading ? [] : ids.filter((id) => !printed.ids.includes(id));
  const delays = { ...printed.delays, ...Object.fromEntries(added.map((id, index) => [id, index * LINE_MS])) };
  setPrinted({ ids, isLoading, delays });
  return delays;
}
