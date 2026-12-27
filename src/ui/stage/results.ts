import type { StageView } from "@/agent/trace/stage";
import type { CardApproval } from "./card-frame";

type Runs = StageView["runs"];
type Decided = Pick<CardApproval, "id">;

// Yang terjadi di run yang sama sesudah kartunya diputuskan. undefined bila run-nya tidak ikut terbaca.
export function eventsAfter({ id }: Decided, runs: Runs) {
  for (const { events } of runs) {
    const index = events.findIndex((event) => event.kind === "tool" && event.approval?.id === id);
    if (index >= 0) return events.slice(index + 1);
  }
  return undefined;
}

// Pelanggannya sudah dibalas sesudah keputusan itu.
export const hasReplied = (approval: Decided, runs: Runs) => (eventsAfter(approval, runs) ?? []).some((event) => event.kind === "tool" && event.name === "send_customer_message" && event.state === "done");

const ORDER_CODE = / (untuk )?[A-Z]{3}-\d{4}\b/g;

// Kalimat langkah Restu sesudah keputusan itu, untuk ditulis di kartunya. Kode pesanannya dilepas, karena judul kartunya sudah
// menyebutnya.
export function resultsOf(approval: Decided, runs: Runs): string[] {
  const done = (eventsAfter(approval, runs) ?? []).flatMap((event) => (event.kind === "tool" && event.state === "done" && event.name !== "update_plan" ? [event.sentence.replaceAll(ORDER_CODE, "")] : []));
  return [...new Set(done)];
}
