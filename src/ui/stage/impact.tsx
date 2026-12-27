import type { ApprovalCard, DiscountForm } from "@/db/schema";
import { applyDiscount, discountImpact, formatRupiah } from "@/lib/money";
import { Amount, Struck } from "@/ui/paper/amount";
import { Ledger, LedgerLine } from "@/ui/paper/ledger";

type Line = ApprovalCard["impact"][number];

const HEADLINES = ["Total", "Tagihan", "Total dibayar"];
const LONGEST_BESIDE = 26; // Huruf yang masih muat di seberang labelnya. Yang lebih panjang ditulis di bawahnya.

// Angka yang sedang diputuskan, paling besar di kartunya.
export const Headline = ({ label, before, after, detail }: Line & { detail?: string }) => (
  <dl className="mt-3 flex items-end justify-between gap-3">
    <dt className="pb-0.5 leading-snug font-bold">
      {label}
      {before && (
        <span className="block text-sm font-medium">
          <Struck>{before}</Struck>
        </span>
      )}
      {detail && <span className="block text-sm font-medium text-tinta-2">{detail}</span>}
    </dt>
    <dd>
      <Amount text={after} />
    </dd>
  </dl>
);

// Nota pesanannya bila diberi diskon sebesar ini. Hitungannya sama dengan di server, jadi angkanya ikut mistar yang digeser.
export function DiscountNote({ form, percent }: { form: DiscountForm; percent: number }) {
  const { items, subtotalIdr, shippingCostIdr } = form;
  const { discountIdr } = applyDiscount({ ...form, discountPct: percent });
  const [total, margin] = discountImpact(form, percent);
  return (
    <>
      <Ledger className="mt-3">
        {items?.map(({ qty, name, totalIdr }) => (
          <LedgerLine key={name} qty={qty} label={name}>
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
      {total && <Headline {...total} />}
      {margin && (
        <p className="mt-2 flex flex-wrap justify-between gap-x-3 border-t-[1.5px] border-garis pt-2 text-sm">
          {margin.label}
          <span className="tabular-nums">
            {margin.before} menjadi <strong className="font-extrabold">{margin.after}</strong>
          </span>
        </p>
      )}
    </>
  );
}

// Akibat dari aksi lain, dari yang ditulis tool-nya.
export function Impact({ lines }: { lines: Line[] }) {
  const main = lines.find(({ label, after }) => HEADLINES.includes(label) && after.startsWith("Rp")) ?? (lines.length === 1 && lines[0]!.after.length <= 4 ? lines[0] : undefined);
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
      {main && <Headline {...main} after={amount} detail={detail} />}
    </>
  );
}

function ImpactLine({ label, before, after }: Line) {
  const isLong = (before ?? "").length + after.length > LONGEST_BESIDE;
  const value = (
    <>
      {before && (isLong ? <span className="text-tinta-2">{before} menjadi </span> : <Struck>{before}</Struck>)} {after}
    </>
  );
  if (!isLong) return <LedgerLine label={label}>{value}</LedgerLine>;
  return <LedgerLine label={<span className="text-tinta-2">{label}</span>} detail={<span className="font-semibold text-tinta">{value}</span>} />;
}
