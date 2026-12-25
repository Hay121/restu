import type { Today } from "@/domain/store/today";
import { formatRupiah } from "@/lib/money";
import { formatAge, formatDate } from "@/lib/time";
import { TextLink } from "./link";
import { Note, NoteLine } from "./note";

const CODES_SHOWN = 3;

// Angka hari ini dalam bentuk nota. Di bawah angka yang bisa dikerjakan ada jalannya: siapa yang ditagih dan apa yang dikemas.
export const TodayNote = ({ today: { newOrders, incomeIdr, awaiting, toShip }, now }: { today: Today; now: Date }) => (
  <Note>
    <p className="text-sm text-tinta-2">{formatDate(now)}, sejak tengah malam</p>
    <dl className="mt-1 grid gap-1">
      <NoteLine label="Pesanan masuk">{newOrders}</NoteLine>
      <NoteLine label="Omzet" detail="termasuk ongkir">
        {formatRupiah(incomeIdr)}
      </NoteLine>
    </dl>
    <p className="mt-4 border-t border-dashed border-garis-kuat pt-3 text-sm text-tinta-2">Yang masih berjalan</p>
    <dl className="mt-1 grid gap-1">
      <NoteLine
        label="Menunggu dibayar"
        detail={
          awaiting.oldestAt && (
            <>
              {awaiting.count} pesanan, {awaiting.count > 1 && "yang paling lama "}dibuat {formatAge(awaiting.oldestAt, now)}
              <span className="flex flex-wrap gap-x-4 text-tinta">
                <TextLink href="/pesanan?status=awaiting_payment">Lihat pesanannya</TextLink>
                <TextLink href="/misi">Minta Restu menagih</TextLink>
              </span>
            </>
          )
        }
      >
        {awaiting.count > 0 ? formatRupiah(awaiting.totalIdr) : "tidak ada"}
      </NoteLine>
      <NoteLine
        label="Siap dikirim"
        detail={
          toShip.length > 0 && (
            <span className="grid justify-items-start text-tinta">
              {toShip.slice(0, CODES_SHOWN).map(({ code, customerName }) => (
                <TextLink key={code} href={`/pesanan/${code}`}>{`${code} untuk ${customerName}`}</TextLink>
              ))}
              {toShip.length > CODES_SHOWN && <TextLink href="/pesanan">{`Lihat ${toShip.length - CODES_SHOWN} lainnya di Pesanan`}</TextLink>}
            </span>
          )
        }
      >
        {toShip.length > 0 ? `${toShip.length} pesanan` : "tidak ada"}
      </NoteLine>
    </dl>
  </Note>
);
