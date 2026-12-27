import { GoodsRow, readGoods } from "./goods";
import { ConsoleLink } from "./link";

type Order = { code: string; customerName: string; goods: string };

// Pesanan yang tinggal dikemas, barangnya sudah diambilkan ke atas rak. Papannya disambung dari tiap pesanan.
export const ReadyShelf = ({ orders }: { orders: Order[] }) => (
  <ul className="mt-2 flex text-tinta">
    {orders.map(({ code, customerName, goods }) => (
      <li key={code} className="flex min-w-0 flex-1 basis-0">
        <ConsoleLink href={`/pesanan/${code}`} className="group flex w-full flex-col">
          <GoodsRow goods={readGoods(goods)} most={3} className="grow justify-center text-[3.5rem] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1" />
          <span aria-hidden className="papan-rak block w-full" />
          <span className="min-h-11 px-1 pt-2 text-center text-sm leading-snug font-bold underline decoration-[1.5px] underline-offset-4 group-hover:decoration-[3px]">{`${code} untuk ${customerName}`}</span>
        </ConsoleLink>
      </li>
    ))}
  </ul>
);
