import type { Activity } from "@/domain/audit/latest";
import { formatMoment } from "@/lib/time";
import { ActorLine } from "./actor";
import { ConsoleLink } from "./link";

// Yang terakhir terjadi di toko. Tiap barisnya menuju tempat kejadiannya.
export const ActivityList = ({ rows, now }: { rows: Activity[]; now: Date }) => (
  <ol className="mt-1 divide-y divide-garis">
    {rows.map((row) => {
      const href = placeOf(row);
      const content = (
        <>
          <p className="text-sm group-hover:underline">{sentenceOf(row)}</p>
          <ActorLine actor={row.actor} isApproved={row.isApproved} action={row.action} time={formatMoment(row.createdAt, now)} />
        </>
      );
      return (
        <li key={row.id}>
          {href ? (
            <ConsoleLink href={href} className="group block py-2 underline-offset-4">
              {content}
            </ConsoleLink>
          ) : (
            <div className="py-2">{content}</div>
          )}
        </li>
      );
    })}
  </ol>
);

// Audit percakapan tidak menyebut namanya, jadi kalimatnya disusun di sini. Yang lain memakai kalimat auditnya sendiri.
function sentenceOf({ action, actor, customerName, summary }: Activity): string {
  if (!customerName) return summary;
  if (action === "message.received") return `${customerName} menulis`;
  if (action === "message.sent") {
    return { agent: `Restu membalas ${customerName}`, owner: `Kamu membalas ${customerName}`, system: `Pesan otomatis terkirim ke ${customerName}`, customer: summary }[actor];
  }
  if (action === "conversation.taken_over") return `Kamu mengambil alih percakapan ${customerName}`;
  if (action === "conversation.released") return `Kamu mengembalikan percakapan ${customerName} ke Restu`;
  if (action === "conversation.handed_over") return `Restu menyerahkan percakapan ${customerName} ke kamu`;
  if (action === "conversation.retried") return `Kamu meminta Restu mencoba lagi untuk ${customerName}`;
  return summary;
}

function placeOf({ entityType, entityId, orderCode, action }: Activity): string | null {
  if (orderCode) return `/pesanan/${orderCode}`;
  if (entityType === "conversation") return `/percakapan/${entityId}`;
  if (entityType === "run") return `/jejak/${entityId}`;
  if (entityType === "mandate") return "/batas-kuasa";
  if (entityType !== "approval") return null;
  if (action === "approval.requested") return "/restu";
  return action === "approval.expired" || action === "approval.cancelled" ? "/restu?tab=kedaluwarsa" : "/restu?tab=diputuskan";
}
