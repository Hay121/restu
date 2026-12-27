import { Fragment } from "react";
import type { Activity } from "@/domain/audit/latest";
import { formatMoment } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { Printout } from "@/ui/paper/printout";
import { actorLook } from "./actor";
import { ConsoleLink } from "./link";
import { placeOf } from "./place";

// Yang terakhir terjadi di toko, di kertas sambung seperti Jejak dan Audit. Tiap barisnya menuju tempat kejadiannya.
export const ActivityList = ({ rows, now }: { rows: Activity[]; now: Date }) => (
  <Printout className="mt-3">
    <ol>
      {rows.map((row) => {
        const href = placeOf(row);
        const { label, icon: Icon, tone } = actorLook(row);
        const content = (
          <>
            {row.customerName ? (
              <Avatar name={row.customerName} size="s" />
            ) : (
              <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full bg-kertas ${tone}`}>
                <Icon size={18} strokeWidth={2} />
              </span>
            )}
            <span className="min-w-0">
              <span className="block leading-snug font-bold wrap-anywhere group-hover:underline"><Unbroken text={sentenceOf(row)} /></span>
              <span className="block text-arsip-teks tabular-nums">{`${label}, ${formatMoment(row.createdAt, now)}`}</span>
            </span>
          </>
        );
        return (
          <li key={row.id} className="-mx-2 text-sm odd:bg-arsip-tua">
            {href ? (
              <ConsoleLink href={href} className="group flex items-start gap-2.5 px-2 py-2 underline-offset-4 -outline-offset-3">
                {content}
              </ConsoleLink>
            ) : (
              <div className="flex items-start gap-2.5 px-2 py-2">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  </Printout>
);

// Kode pesanan tidak dipotong di tanda hubungnya, karena barisnya pendek.
const Unbroken = ({ text }: { text: string }) =>
  text.split(/([A-Z]+-\d+)/).map((part, index) => (index % 2 === 1 ? <span key={index} className="whitespace-nowrap">{part}</span> : <Fragment key={index}>{part}</Fragment>));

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
  if (action === "customer.blocked") return `Kamu memblokir ${customerName}`;
  if (action === "customer.unblocked") return `Kamu membuka blokir ${customerName}`;
  return summary;
}
