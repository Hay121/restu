import { createHmac } from "node:crypto";
import type { approvals } from "../../db/schema.ts";
import { env } from "../../lib/env.ts";

export type Approval = typeof approvals.$inferSelect;

// Kartu dari ask_owner: yang ditunggu jawabannya, bukan izinnya.
export const isQuestion = ({ card }: Pick<Approval, "card">) => card.form?.field === "answer";

type Sealed = Pick<Approval, "tenantId" | "runId" | "callId" | "toolName" | "args" | "card" | "status" | "finalArgs">;

// Segel mengikat yang dibaca pemilik, yang ia putuskan, dan yang akan dikerjakan menjadi satu. Rahasianya hanya ada
// di server, jadi baris yang diubah langsung di basis data ketahuan, dan aksinya tidak dikerjakan.
export function sealOf({ tenantId, runId, callId, toolName, args, card, status, finalArgs }: Sealed): string {
  const content = canonical({ tenantId, runId, callId, toolName, args, card, status, finalArgs });
  return createHmac("sha256", env().APPROVAL_HMAC_SECRET).update(content).digest("hex");
}

export const isSealed = (approval: Sealed & { seal: string }) => approval.seal === sealOf(approval);

// Isi yang sama selalu menjadi teks yang sama. jsonb tidak menyimpan urutan kunci, jadi kuncinya diurutkan di sini.
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === "object" && inner !== null && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );
}
