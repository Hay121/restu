import type { ApprovalCard, DiscountForm } from "@/db/schema";
import { applyDiscount, discountImpact, formatRupiah } from "@/lib/money";
import { ProductArt } from "@/ui/art/product-art";
import { Avatar } from "@/ui/avatar";
import { Amount, Struck } from "@/ui/paper/amount";
import { Ledger, LedgerLine } from "@/ui/paper/ledger";

type Line = ApprovalCard["impact"][number];
// isStacked: kartunya sempit, jadi angka besarnya di baris sendiri, di bawah labelnya.
type Layout = { isStacked?: boolean };

const HEADLINE = /^(Total|Tagihan)\b/;
const PEOPLE = ["Pelanggan", "Penerima"];
const LONGEST_BESIDE = 26; // Huruf yang masih muat di seberang labelnya. Yang lebih panjang ditulis di bawahnya.

// Angka yang sedang diputuskan, paling besar di kartunya.
export const Headline = ({ label, before, after, detail, isStacked = false }: Line & Layout & { detail?: string }) => (
  <dl className={`mt-3 ${isStacked ? "" : "flex items-end justify-between gap-3"}`}>
    <dt className={`leading-snug font-bold ${isStacked ? "flex flex-wrap items-baseline justify-between gap-x-3" : "pb-0.5"}`}>
      {label}
      {before && (
        <span className="block text-sm font-medium">
          <Struck>{before}</Struck>
        </span>
      )}
      {detail && <span className="block text-sm font-medium text-tinta-2">{detail}</span>}
    </dt>
    <dd className={isStacked ? "mt-1.5 text-right" : ""}>
      <Amount text={after} share={isStacked ? 0.97 : undefined} />
    </dd>
  </dl>
);

// Nota pesanannya bila diberi diskon sebesar ini. Hitungannya sama dengan di server, jadi angkanya ikut mistar yang digeser.
export function DiscountNote({ form, percent, ...layout }: { form: DiscountForm; percent: number } & Layout) {
  const { items, subtotalIdr, shippingCostIdr } = form;
  const { discountIdr } = applyDiscount({ ...form, discountPct: percent });
  const [total, margin] = discountImpact(form, percent);
  return (
    <>
      <Ledger className="mt-3">
        {items?.map(({ qty, name, totalIdr }) => (
          <LedgerLine key={name} qty={qty} label={<Goods name={name} />}>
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
      {total && <Headline {...total} {...layout} />}
      {margin && (
        <p className="mt-2 flex flex-wrap justify-between gap-x-3 border-t-[1.5px] border-garis pt-2 text-sm">
          {margin.label}
          <span className="tabular-nums">
            {margin.before && <Struck>{margin.before}</Struck>} <strong className="ml-1 font-extrabold">{margin.after}</strong>
          </span>
        </p>
      )}
    </>
  );
}

// Gambarnya hanya bila kartunya cukup lebar. Takarannya tidak dipisah dari angkanya: "200 g" selalu sebaris.
const Goods = ({ name }: { name: string }) => (
  <span className="flex items-center gap-2">
    <ProductArt name={name} className="hidden size-8 shrink-0 @xs:block" />
    {name.replaceAll(/(\d) (?=\p{L}+\b)/gu, "$1\u00a0")}
  </span>
);

// Akibat dari aksi lain, dari yang ditulis tool-nya.
export function Impact({ lines, ...layout }: { lines: Line[] } & Layout) {
  const main = lines.find(({ label, after }) => HEADLINE.test(label) && after.startsWith("Rp")) ?? (lines.length === 1 && lines[0]!.after.length <= 4 ? lines[0] : undefined);
  const others = lines.filter((line) => line !== main);
  const [amount = "", detail] = main?.after.split(/, (.*)/s) ?? [];
  return (
    <>
      {others.length > 0 && (
        <Ledger className="mt-3">
          {others.map((line) => (
            <ImpactLine key={line.label} {...line} />
          ))}
        </Ledger>
      )}
      {main && <Headline {...main} after={amount} detail={detail} {...layout} />}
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
