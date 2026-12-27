import type { OrderRow } from "@/domain/orders/list";
import type { Today } from "@/domain/store/today";
import { formatRupiah } from "@/lib/money";
import { formatAge, formatDate } from "@/lib/time";
import { Amount } from "@/ui/paper/amount";
import { TextLink } from "./link";
import { MissionLink } from "./mission-link";
import { Note, NoteLine } from "./note";
import { ReadyShelf } from "./ready-shelf";

const CODES_SHOWN = 3;

// parcels: isi pesanan yang perlu dikemas, untuk gambar barangnya. billingCommand: perintah misi untuk menagih yang belum dibayar.
type Props = { today: Today; parcels?: Pick<OrderRow, "code" | "goods">[]; now: Date; storeSlug: string; billingCommand: string };

// Angka hari ini dalam bentuk nota. Di bawah angka yang bisa dikerjakan ada jalannya: siapa yang ditagih dan apa yang dikemas.
export const TodayNote = ({ today: { newOrders, incomeIdr, awaiting, toShip }, parcels = [], now, storeSlug, billingCommand }: Props) => (
  <Note className="mt-3">
    <p className="text-sm text-tinta-2">{formatDate(now)}, sejak tengah malam</p>
    <dl className="mt-1">
      <NoteLine label="Pesanan masuk">{newOrders}</NoteLine>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <dt className="font-extrabold">Omzet</dt>
        <dd className="order-1 mt-1 basis-full text-right">
          <Amount text={formatRupiah(incomeIdr)} share={0.97} />
        </dd>
        <dd className="text-sm text-tinta-2">termasuk ongkir</dd>
      </div>
    </dl>
    <dl className={PART}>
      <NoteLine
        label="Belum dibayar"
        detail={
          awaiting.oldestAt && (
            <>
              {awaiting.count} pesanan, {awaiting.count > 1 && "yang paling lama "}dibuat {formatAge(awaiting.oldestAt, now).replaceAll(" ", "\u00a0")}
              <span className="flex flex-wrap gap-x-3 text-tinta">
                <TextLink href="/pesanan?status=awaiting_payment">Lihat pesanan</TextLink>
                <MissionLink storeSlug={storeSlug} command={billingCommand} isText>
                  Minta Restu menagih
                </MissionLink>
              </span>
            </>
          )
        }
      >
        {awaiting.count > 0 ? formatRupiah(awaiting.totalIdr) : "tidak ada"}
      </NoteLine>
    </dl>
    <dl className={PART}>
      <NoteLine
        label="Perlu dikemas"
        detail={
          toShip.length > 0 && (
            <>
              <ReadyShelf orders={toShip.slice(0, CODES_SHOWN).map((order) => ({ ...order, goods: parcels.find(({ code }) => code === order.code)?.goods ?? "" }))} />
              {toShip.length > CODES_SHOWN && (
                <span className="text-tinta">
                  <TextLink href="/pesanan">{`Lihat ${toShip.length - CODES_SHOWN} lainnya di Pesanan`}</TextLink>
                </span>
              )}
            </>
          )
        }
      >
        {toShip.length > 0 ? `${toShip.length} pesanan` : "tidak ada"}
      </NoteLine>
    </dl>
  </Note>
);

const PART = "mt-3 border-t-2 border-dashed border-garis pt-3";
