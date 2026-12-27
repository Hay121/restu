import { useState } from "react";
import type { Trace } from "@/agent/trace/read";

const LINE_MS = 140;

type Run = Pick<Trace, "id" | "events">;
type Printed = { keys: string[]; isLoading: boolean; delays: Record<string, number> };

// Nomor catatan bisa sama di dua run, jadi id run-nya ikut.
export const lineKey = (runId: string, lineId: string) => `${runId}/${lineId}`;

// Baris yang menyusul tercetak satu per satu, walau datangnya bersamaan. Hasilnya jeda tiap baris baru dalam milidetik,
// menurut lineKey.
export function usePrinting(runs: Run[], isLoading = false): Printed["delays"] {
  const [printed, setPrinted] = useState(() => printNext(null, runs, isLoading));
  const next = printNext(printed, runs, isLoading);
  if (next !== printed) setPrinted(next);
  return next.delays;
}

// Yang sudah ada saat Jejaknya dibuka langsung tampil. Begitu juga sesudah pelanggan lain dibuka: isinya dimuat dari awal.
export function printNext(printed: Printed | null, runs: Run[], isLoading: boolean): Printed {
  const keys = runs.flatMap(({ id, events }) => events.map((event) => lineKey(id, event.id)));
  if (printed?.isLoading === isLoading && printed.keys.join() === keys.join()) return printed;
  if (!printed || printed.isLoading || isLoading) return { keys, isLoading, delays: {} };
  const added = keys.filter((key) => !printed.keys.includes(key));
  return { keys, isLoading, delays: { ...printed.delays, ...Object.fromEntries(added.map((key, index) => [key, index * LINE_MS])) } };
}
