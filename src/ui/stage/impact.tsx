import type { CSSProperties, ReactNode } from "react";
import type { ApprovalCard, DiscountForm } from "@/db/schema";
import { applyDiscount, discountImpact, formatRupiah } from "@/lib/money";
import { ProductArt } from "@/ui/art/product-art";
import { Avatar } from "@/ui/avatar";
import { Amount, roomBeside, Struck } from "@/ui/paper/amount";
import { Ledger, LedgerLine } from "@/ui/paper/ledger";
import { keepUnits } from "@/ui/unbroken";

type Line = ApprovalCard["impact"][number];
// isStacked: kartunya sempit, jadi angka besarnya di baris sendiri, di bawah labelnya. Di ponsel tetap sebaris, supaya
// tombol di bawahnya terlihat tanpa menggulung.
type Layout = { isStacked?: boolean };
const BELOW_ON_PHONE = "max-sm:order-2"; // Rincian yang di ponsel turun ke bawah tombolnya, lihat LooseCard.

const HEADLINE = /^(Total|Tagihan)\b/;
const PEOPLE = ["Pelanggan", "Penerima"];
const LONGEST_BESIDE = 26; // Huruf yang masih muat di seberang labelnya. Yang lebih panjang ditulis di bawahnya.
const LABEL_WIDTH = 7.5; // Label terpanjang di samping angka besarnya beserta jaraknya, dalam rem.

// Angka yang sedang diputuskan, paling besar di kartunya. Tetap sebaris dengan labelnya berapa pun angkanya, jadi tombol di
// bawahnya tidak melonjak selagi mistarnya digeser. Bila hurufnya dibesarkan di layar sempit, angkanya turun ke barisnya sendiri.
export const Headline = ({ label, before, after, detail, isStacked = false }: Line & Layout & { detail?: string }) => (
  <dl className={`flex flex-wrap items-end gap-x-3 ${isStacked ? "sm:block" : ""}`}>
    <dt className={`min-w-0 grow basis-26 pb-0.5 leading-snug font-bold ${isStacked ? "sm:flex sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-3 sm:pb-0" : ""}`}>
      {label}
      {before && (
        <span className="block text-sm font-medium">
          <Struck>{before}</Struck>
        </span>
      )}
      {detail && <span className="block text-sm font-medium text-tinta-2">{detail}</span>}
    </dt>
    <dd style={isStacked ? { "--ruang-ponsel": roomBeside(LABEL_WIDTH) } as CSSProperties : undefined} className={`ml-auto ${isStacked ? "max-sm:[--ruang:var(--ruang-ponsel)] sm:mt-1.5 sm:text-right" : ""}`}>
      <Amount text={after} share={0.97} beside={isStacked ? undefined : LABEL_WIDTH} />
    </dd>
  </dl>
);

type Discount = { form: DiscountForm; percent: number };

export function DiscountTotal({ form, percent, ...layout }: Discount & Layout) {
  const [total] = discountImpact(form, percent);
  return total && <Headline {...total} {...layout} />;
}

// Nota pesanannya bila diberi diskon sebesar ini. Hitungannya sama dengan di server, jadi angkanya ikut mistar yang digeser.
// children: totalnya, di kartu yang tidak menempelkannya bersama tombolnya.
export function DiscountNote({ form, percent, children }: Discount & { children?: ReactNode }) {
  const { items, subtotalIdr, shippingCostIdr } = form;
  const { discountIdr } = applyDiscount({ ...form, discountPct: percent });
  const [, margin] = discountImpact(form, percent);
  return (
    <>
      <Ledger className={`mt-3 ${children ? BELOW_ON_PHONE : ""}`}>
        {items?.map(({ qty, name, totalIdr }, index) => (
          <LedgerLine key={index} qty={qty} label={<Goods name={name} />}>
            {formatRupiah(totalIdr)}
          </LedgerLine>
        )) ?? (
          <LedgerLine hasQty label="Harga barang">
            {formatRupiah(subtotalIdr)}
          </LedgerLine>
        )}
        <LedgerLine hasQty label={`Diskon ${percent}%`}>
          {formatRupiah(-discountIdr)}
        </LedgerLine>
        {shippingCostIdr > 0 && (
          <LedgerLine hasQty label="Ongkir">
            {formatRupiah(shippingCostIdr)}
          </LedgerLine>
        )}
      </Ledger>
      {children && <div className="mt-3">{children}</div>}
      {margin && (
        <p className={`mt-2 flex flex-wrap justify-between gap-x-3 text-sm ${children ? `${BELOW_ON_PHONE} sm:border-t-[1.5px] sm:border-garis sm:pt-2` : ""}`}>
          {margin.label}
          <span className="tabular-nums">
            {margin.before && <Struck>{margin.before}</Struck>} <strong className="ml-1 font-extrabold">{margin.after}</strong>
          </span>
        </p>
      )}
    </>
  );
}

// Gambarnya hanya bila kartunya cukup lebar.
const Goods = ({ name }: { name: string }) => (
  <span className="flex items-center gap-2">
    <ProductArt name={name} className="hidden size-8 shrink-0 @xs:block" />
    {keepUnits(name)}
  </span>
);

// Akibat dari aksi lain, dari yang ditulis tool-nya. Yang paling menentukan ditulis besar oleh ImpactTotal.
const mainOf = (lines: Line[]) =>
  lines.find(({ label, after }) => HEADLINE.test(label) && after.startsWith("Rp")) ?? (lines.length === 1 && lines[0]!.after.length <= 4 ? lines[0] : undefined);

export function ImpactTotal({ lines, ...layout }: { lines: Line[] } & Layout) {
  const main = mainOf(lines);
  const [amount = "", detail] = main?.after.split(/, (.*)/s) ?? [];
  return main && <Headline {...main} after={amount} detail={detail} {...layout} />;
}

export function Impact({ lines, children }: { lines: Line[]; children?: ReactNode }) {
  const main = mainOf(lines);
  const others = lines.filter((line) => line !== main);
  return (
    <>
      {others.length > 0 && (
        <Ledger className={`mt-3 ${children && main ? BELOW_ON_PHONE : ""}`}>
          {others.map((line) => (
            <ImpactLine key={line.label} {...line} />
          ))}
        </Ledger>
      )}
      {children && <div className="mt-3 empty:hidden">{children}</div>}
    </>
  );
}

function ImpactLine({ label, before, after }: Line) {
  if (PEOPLE.includes(label)) return <LedgerLine label={<span className="text-tinta-2">{label}</span>} detail={<People names={after.split(", ")} />} />;
  const isLong = (before ?? "").length + after.length > LONGEST_BESIDE;
  const value = (
    <>
      {before && (isLong ? <span className="text-tinta-2">{before} menjadi </span> : <Struck>{before}</Struck>)} {after}
    </>
  );
  if (!isLong) return <LedgerLine label={label}>{value}</LedgerLine>;
  return <LedgerLine label={<span className="text-tinta-2">{label}</span>} detail={<span className="font-semibold text-tinta">{value}</span>} />;
}

const People = ({ names }: { names: string[] }) => (
  <span className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 pb-0.5 font-semibold text-tinta">
    {names.map((name) => (
      <span key={name} className="inline-flex items-center gap-2">
        <Avatar name={name} size="s" /> {name}
      </span>
    ))}
  </span>
);
