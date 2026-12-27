import type { StageView } from "@/agent/trace/stage";
import type { Tab } from "@/ui/stage/panels";

// Panel yang sedang ada kejadiannya. Di ponsel hanya satu panel yang tampak, jadi tayangannya pindah sendiri ke sana: ke
// jejaknya selama agen bekerja, ke meja pemilik begitu ada yang menunggu, lalu ke hasilnya.
export function busiestTab({ approvals, runs }: Pick<StageView, "approvals" | "runs">, isMission: boolean): Tab {
  if (approvals.some(({ status }) => status === "pending")) return "desk";
  if (runs.some(({ status }) => status === "queued" || status === "running")) return "trace";
  return isMission ? "desk" : "phone";
}
