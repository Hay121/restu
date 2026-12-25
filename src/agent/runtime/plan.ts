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
  const results = steps.slice(lastPlanned).filter((step) => step.type === "tool_result" && step.toolName !== "update_plan");
  const isProven = results.length > 0 && results.every((step) => step.type === "tool_result" && step.payload.ok && step.toolName !== "handover_to_human");
  return isProven ? plan.map((step) => (step === open[0] ? { ...step, status: "done" } : step)) : plan;
}
