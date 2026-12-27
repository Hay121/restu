import type { ToolEvent } from "@/agent/trace/read";

// Aksi yang diputuskan aturan lebih dulu, jadi baru boleh diceritakan sesudahnya.
export const NEEDS_DECISION = ["create_payment_link", "apply_discount", "issue_refund", "send_bulk_messages", "confirm_payment_manually", "book_courier", "cancel_order", "adjust_stock"];

// Aksi yang ditolak aturan dan tidak diganti dengan yang boleh. Balasan yang ditahan sudah ditulis ulang oleh Restu, jadi tidak
// dihitung.
export function refusedIn(calls: ToolEvent[]): ToolEvent | undefined {
  const index = calls.findLastIndex(({ name, decision }) => decision?.kind === "DENY" && name !== "send_customer_message");
  return calls.slice(index + 1).some(({ name, state }) => NEEDS_DECISION.includes(name) && state === "done") ? undefined : calls[index];
}
