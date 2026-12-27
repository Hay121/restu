import type { OrderRow } from "@/domain/orders/list";
import { formatRupiah } from "@/lib/money";
import { TextLink } from "./link";
import { MissionLink } from "./mission-link";
import { FINISHED, hrefOf, PACKING, type OrderGroup } from "./order-groups";
import { OrderRows } from "./order-rows";
import { Section } from "./page";
import { Parcels } from "./parcels";

const FINISHED_SHOWN = 5; // Di samping kelompok lain. Sisanya lewat "Lihat semua".

type Props = {
  group: OrderGroup;
  orders: OrderRow[]; // Boleh memuat kelompok lain.
  total: number; // Semua pesanan di kelompok ini, juga yang tidak ikut terbaca.
  isAlone: boolean; // Sedang disaring, jadi hanya kelompok ini yang tampil.
  now: Date;
  storeSlug: string;
  billingCommand: string; // Perintah misi untuk menagih yang belum dibayar.
};

// Satu kelompok pesanan. Yang perlu dikemas tampil sebagai dus, dari yang paling lama menunggu. Selebihnya baris, terbaru di
// atas.
export function OrderSection({ group, orders, total, isAlone, now, storeSlug, billingCommand }: Props) {
  const all = orders.filter(({ status }) => group.statuses.includes(status));
  const shown = group === FINISHED && !isAlone ? all.slice(0, FINISHED_SHOWN) : all;
  const bills = all.filter(({ status }) => status === "awaiting_payment");
  const drafts = all.filter(({ status }) => status === "draft").length; // Belum ditagih, jadi tidak ikut dijumlahkan.
  return (
    <Section
      title={group.title}
      action={
        bills.length > 0 && (
          <MissionLink storeSlug={storeSlug} command={billingCommand}>
            Minta Restu menagih
          </MissionLink>
        )
      }
    >
      {group === PACKING && <p className="text-sm @xl:text-base">Kamu mengemas, Restu memesan kurirnya.</p>}
      {bills.length > 0 && (
        <p>
          <strong className="font-extrabold">{formatRupiah(bills.reduce((sum, { totalIdr }) => sum + totalIdr, 0))}</strong> ditunggu dari {bills.length} pesanan.
          {drafts > 0 && ` ${drafts} lagi masih draf, belum ditagih.`}
        </p>
      )}
      {group === PACKING ? <Parcels orders={shown.toReversed()} now={now} /> : <OrderRows orders={shown} now={now} />}
      {shown.length < total &&
        (isAlone ? <p className="mt-3 text-sm">{`Yang tampil ${shown.length} pesanan terbaru dari ${total}.`}</p> : <TextLink href={hrefOf(group)}>{`Lihat semua ${total} pesanan`}</TextLink>)}
    </Section>
  );
}
