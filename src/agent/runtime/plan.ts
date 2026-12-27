import type { PlanStep } from "../../db/schema.ts";
import type { Step } from "./history.ts";

// Menutup langkah terakhir butuh satu giliran model lagi, dan agen hampir selalu melewatkannya. Akibatnya pekerjaan yang
// sudah selesai masih tertulis "sedang dikerjakan". Kodenya menutup langkah itu hanya bila buktinya ada: tidak ada langkah lain
// yang terbuka, dan sejak rencananya terakhir ditulis ada tool yang dijalankan dan semuanya berhasil. Sesudah percakapan
// diserahkan ke pemilik, langkahnya memang belum selesai.
export function closedPlan(plan: PlanStep[], steps: Step[]): PlanStep[] {
  const open = plan.filter(({ status }) => status === "pending" || status === "in_progress");
  if (open.length !== 1 || open[0]?.status !== "in_progress") return plan;

  const lastPlanned = steps.findLastIndex((step) => step.type === "model" && step.payload.toolCalls.some(({ name }) => name === "update_plan"));
  const results = steps.slice(lastPlanned).flatMap((step) => (step.type === "tool_result" && step.toolName !== "update_plan" ? [step] : []));
  const isDoneLater = (name: string, index: number) => results.slice(index).some(({ toolName, payload }) => toolName === name && payload.ok);
  // Dua kegagalan ini wajar bila sesudahnya dikerjakan: aksi yang ditunda sampai keputusan sebelumnya dibaca, dan balasan yang
  // ditahan lalu dibetulkan untuk pelanggan yang sama.
  const isFine = ({ toolName, payload }: (typeof results)[number], index: number) =>
    payload.ok ? toolName !== "handover_to_human" : (payload.error.code === "SKIPPED" || toolName === "send_customer_message") && isDoneLater(toolName, index);
  const isProven = results.length > 0 && results.every(isFine);
  return isProven ? plan.map((step) => (step === open[0] ? { ...step, status: "done" } : step)) : plan;
}
