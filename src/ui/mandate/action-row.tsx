import type { Action, OwnerSettings } from "@/agent/mandate/view";
import { Ruler } from "@/ui/ruler";
import { ControlSwitch } from "./control-switch";
import { LEVEL_NAME } from "./look";
import { TryDiscount } from "./try-discount";
import { controlOf, isRanged, RANGES, sentenceOf, zonesOf, type ActionRow as Row, type Control, type RangedAction } from "./zones";

type Props = { row: Row; settings: OwnerSettings; onChange: (settings: OwnerSettings) => void };

const CHOICES: Partial<Record<Action, Control[]>> = { send_customer_message: ["auto", "ask"], send_bulk_messages: ["ask", "deny"] };
const EFFECT: Record<Exclude<Action, RangedAction>, Record<Control, string>> = {
  send_customer_message: {
    auto: "Restu membalas pelanggan yang menulis dalam 24 jam terakhir.",
    ask: "Setiap balasan menunggu restumu.",
    deny: "",
  },
  upsert_draft_order: {
    auto: "Restu mencatat pesanan dan menyisihkan stoknya sendiri. Belum ada yang ditagih.",
    ask: "Setiap draf menunggu restumu.",
    deny: "Restu tidak mencatat pesanan, jadi juga tidak bisa menagih.",
  },
  cancel_order: {
    auto: "Restu membatalkan pesanan yang belum dibayar bila diminta, lalu melepas stoknya.",
    ask: "Setiap pembatalan menunggu restumu.",
    deny: "Restu tidak membatalkan pesanan. Yang tidak dibayar tetap batal sendiri sesudah tagihannya kedaluwarsa.",
  },
  create_document: {
    auto: "Restu membuat kuitansi sesudah pesanannya lunas, dan rekap penjualan bila kamu minta.",
    ask: "Setiap kuitansi dan rekap menunggu restumu.",
    deny: "Restu tidak membuat kuitansi atau rekap. Pelanggan tetap dikabari saat pembayarannya masuk.",
  },
  send_bulk_messages: {
    auto: "",
    ask: "Restu menyiapkan pesannya, misalnya pengingat bayar. Kamu membaca semuanya dulu di satu Kartu Restu, di tingkat mana pun.",
    deny: "Restu hanya melaporkan siapa yang perlu dihubungi. Kamu yang menghubunginya sendiri.",
  },
};
// Mistar kurir hanya mengukur kenaikan ongkirnya. Selain Otomatis, yang ditahan pemesanannya sendiri.
const NO_COURIER = { ask: "Setiap pemesanan kurir menunggu restumu.", deny: "Restu tidak memesan kurir. Paketnya kamu kirim sendiri." };
const NOTE: Partial<Record<Action, { text: string; when: Control[] }>> = {
  send_customer_message: { text: "Untuk menghentikan semua balasan, pakai tombol Jeda.", when: ["auto", "ask"] },
  apply_discount: { text: "Batas paling tinggi berlaku juga untukmu. Geser Dimas untuk mencoba angka lain.", when: ["auto", "ask"] },
  create_payment_link: { text: "Dihitung dari harga barang ditambah ongkir, sebelum dipotong diskon.", when: ["auto"] },
  book_courier: { text: "Kurir dipesan begitu pesanannya lunas. Kenaikannya dihitung dari ongkir yang sudah dibayar pelanggan.", when: ["auto"] },
  cancel_order: { text: "Yang sudah dibayar hanya bisa dibatalkan lewat refund.", when: ["auto", "ask"] },
  issue_refund: { text: "Refund tidak pernah melebihi yang sudah dibayar pelanggan.", when: ["auto", "ask"] },
};

// Satu jenis aksi: siapa yang memegang kendalinya, dan sampai nilai berapa.
export function ActionRow({ row, settings, onChange }: Props) {
  const { name, label, waitsAt } = row;
  const control = controlOf(row, settings);
  const choices = CHOICES[name] ?? ["auto", "ask", "deny"];
  const isHeldByLevel = choices.includes("auto") && waitsAt.includes(settings.autonomy_level);
  const note = NOTE[name];
  return (
    <fieldset className="min-w-0">
      <legend className="float-left w-full text-lg leading-snug font-extrabold @lg:w-[calc(100%-22rem)] @lg:content-center @lg:pr-4">{label}</legend>
      <div className="clear-both pt-2 @lg:float-right @lg:clear-none @lg:w-[21.5rem] @lg:pt-0">
        <ControlSwitch
          name={name}
          choices={choices}
          control={control}
          isHeldByLevel={isHeldByLevel}
          onChoose={(choice) => onChange({ ...settings, actions: { ...settings.actions, [name]: choice } })}
        />
      </div>
      <div className="clear-both pt-2.5">
        {isRanged(name) ? <RangeEditor name={name} row={row} settings={settings} onChange={onChange} /> : <p>{EFFECT[name][control]}</p>}
        {isHeldByLevel && (
          <p className="mt-0.5 text-sm text-tinta-2">
            Di tingkat {LEVEL_NAME[settings.autonomy_level]}, {control === "ask" ? "aksi ini selalu minta restu" : "Otomatis tidak bisa dipilih"}.
          </p>
        )}
        {note?.when.includes(control) && <p className="mt-0.5 text-sm text-tinta-2">{note.text}</p>}
      </div>
    </fieldset>
  );
}

// Mistarnya tergeletak melintang di atas lembarnya, jadi sedikit lebih lebar daripada kertasnya.
const ACROSS = "-mx-6 @lg:-mx-9";

function RangeEditor({ name, row, settings, onChange }: Props & { name: RangedAction }) {
  const { max, step, format, short } = RANGES[name];
  const zones = zonesOf(row, settings);
  const control = controlOf(row, settings);
  const { discount, order, shipping, refund } = settings;
  const auto = {
    apply_discount: discount.auto_max_pct,
    create_payment_link: order.auto_max_idr,
    book_courier: shipping.cost_tolerance_idr,
    issue_refund: refund.auto_max_idr,
  }[name];
  // Kedua penanda diskon saling mendorong, jadi tidak pernah bersilangan.
  const changeAuto = (value: number) =>
    onChange(
      {
        apply_discount: { ...settings, discount: { auto_max_pct: value, hard_max_pct: Math.max(value, discount.hard_max_pct) } },
        create_payment_link: { ...settings, order: { auto_max_idr: value } },
        book_courier: { ...settings, shipping: { ...shipping, cost_tolerance_idr: value } },
        issue_refund: { ...settings, refund: { auto_max_idr: value } },
      }[name],
    );
  const changeHighest = (value: number) => onChange({ ...settings, discount: { auto_max_pct: Math.min(value, discount.auto_max_pct), hard_max_pct: value } });
  const isDiscount = name === "apply_discount";
  const isAuto = control === "auto";
  const hasHighest = isDiscount && control !== "deny";
  return (
    <div className="relative isolate">
      <Ruler
        zones={zones}
        max={max}
        step={step}
        scale={short}
        upper={isAuto ? { label: "Otomatis sampai", value: auto, text: short(auto), spokenText: format(auto), onChange: changeAuto } : undefined}
        lower={hasHighest ? { label: "Paling tinggi, berlaku juga untukmu", value: discount.hard_max_pct, text: short(discount.hard_max_pct), onChange: changeHighest } : undefined}
        className={`mt-2 mb-4 ${ACROSS}`}
      />
      {isDiscount && <TryDiscount zones={zones} max={max} className={ACROSS} />}
      <p className={`font-semibold ${isDiscount ? "mt-4 text-lg" : ""}`}>{name === "book_courier" && !isAuto ? NO_COURIER[control] : sentenceOf(name, zones)}</p>
      {isAuto && auto === 0 && <p className="mt-0.5">Geser penandanya ke kanan kalau Restu boleh memutuskan sendiri.</p>}
    </div>
  );
}
