import type { Activity } from "@/domain/audit/latest";

// Halaman tempat kejadian sebuah catatan audit, atau null bila tidak punya halaman sendiri.
export function placeOf({ entityType, entityId, orderCode, action }: Pick<Activity, "entityType" | "entityId" | "orderCode" | "action">): string | null {
  if (orderCode) return `/pesanan/${orderCode}`;
  if (entityType === "conversation") return `/percakapan/${entityId}`;
  if (entityType === "customer") return `/pelanggan/${entityId}`;
  if (entityType === "run") return `/jejak/${entityId}`;
  if (entityType === "mandate" || entityType === "owner_note") return "/batas-kuasa";
  if (entityType === "file") return "/katalog"; // Berkas stok diunggah dari sana.
  if (entityType !== "approval") return null;
  if (action === "approval.requested") return "/restu";
  return action === "approval.expired" || action === "approval.cancelled" ? "/restu?tab=kedaluwarsa" : "/restu?tab=diputuskan";
}
