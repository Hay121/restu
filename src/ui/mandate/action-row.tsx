import type { Action, OwnerSettings } from "@/agent/mandate/view";
import { LEVEL_NAME, LOOK } from "./look";
import { Ruler } from "./ruler";
import { Slider } from "./slider";
import { controlOf, isRanged, RANGES, sentenceOf, zonesOf, type ActionRow as Row, type Control, type RangedAction } from "./zones";

type Props = { row: Row; settings: OwnerSettings; saved: OwnerSettings; onChange: (settings: OwnerSettings) => void };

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
const NOTE: Partial<Record<Action, { text: string; when: Control[] }>> = {
  send_customer_message: { text: "Untuk menghentikan semua balasan, pakai tombol Jeda.", when: ["auto", "ask"] },
  create_payment_link: { text: "Dihitung dari harga barang ditambah ongkir, sebelum dipotong diskon.", when: ["auto"] },
  book_courier: { text: "Kurir dipesan begitu pesanannya lunas. Kenaikannya dihitung dari ongkir yang sudah dibayar pelanggan.", when: ["auto"] },
  cancel_order: { text: "Yang sudah dibayar hanya bisa dibatalkan lewat refund.", when: ["auto", "ask"] },
  issue_refund: { text: "Refund tidak pernah melebihi yang sudah dibayar pelanggan.", when: ["auto", "ask"] },
};

// Satu jenis aksi: siapa yang memegang kendalinya, dan sampai nilai berapa.
export function ActionRow({ row, settings, saved, onChange }: Props) {
  const { name, label, waitsAt } = row;
  const control = controlOf(row, settings);
  const choices = CHOICES[name] ?? ["auto", "ask", "deny"];
  const isHeldByLevel = choices.includes("auto") && waitsAt.includes(settings.autonomy_level);
  const note = NOTE[name];
  return (
    <li className="border-t border-garis py-5">
      <fieldset className="min-w-0">
        <legend className="float-left mr-4 min-h-11 content-center text-lg font-semibold">{label}</legend>
        <Choices
          name={name}
          choices={choices}
          control={control}
          isHeldByLevel={isHeldByLevel}
          onChoose={(choice) => onChange({ ...settings, actions: { ...settings.actions, [name]: choice } })}
        />
        <div className="clear-both pt-3">
          {isRanged(name) ? (
            <RangeEditor name={name} row={row} settings={settings} saved={saved} onChange={onChange} />
          ) : (
            <p>{EFFECT[name][control]}</p>
          )}
          {isHeldByLevel && control === "ask" && <p className="mt-1 text-sm text-tinta-2">Di tingkat {LEVEL_NAME[settings.autonomy_level]}, aksi ini selalu minta restu.</p>}
          {note?.when.includes(control) && <p className="mt-1 text-sm text-tinta-2">{note.text}</p>}
        </div>
      </fieldset>
    </li>
  );
}

type ChoicesProps = { name: Action; choices: Control[]; control: Control; isHeldByLevel: boolean; onChoose: (choice: Control) => void };

function Choices({ name, choices, control, isHeldByLevel, onChoose }: ChoicesProps) {
  return (
    <div className="flex overflow-hidden rounded-m border border-garis-kuat bg-permukaan max-sm:clear-both sm:ml-auto sm:w-fit">
      {choices.map((choice) => {
        const { icon: Icon, label, soft } = LOOK[choice];
        const isDisabled = choice === "auto" && isHeldByLevel;
        return (
          <label
            key={choice}
            className={`relative flex min-h-11 flex-1 items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-semibold whitespace-nowrap not-first:border-l not-first:border-garis max-sm:flex-col max-sm:gap-0.5 max-sm:px-1 ${soft} has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-tinta ${isDisabled ? "text-tinta-2 line-through" : "cursor-pointer hover:bg-manual-lembut"}`}
          >
            <input type="radio" name={name} value={choice} checked={control === choice} disabled={isDisabled} onChange={() => onChoose(choice)} className="absolute inset-0 cursor-[inherit] opacity-0" />
            <Icon size={16} strokeWidth={1.75} aria-hidden /> {label}
          </label>
        );
      })}
    </div>
  );
}

function RangeEditor({ name, row, settings, saved, onChange }: Props & { name: RangedAction }) {
  const { max, step, format } = RANGES[name];
  const zones = zonesOf(row, settings);
  const { discount } = settings;
  const auto = {
    apply_discount: { label: "Otomatis sampai", value: discount.auto_max_pct, saved: saved.discount.auto_max_pct },
    create_payment_link: { label: "Otomatis sampai", value: settings.order.auto_max_idr, saved: saved.order.auto_max_idr },
    book_courier: { label: "Otomatis sampai", value: settings.shipping.cost_tolerance_idr, saved: saved.shipping.cost_tolerance_idr },
    issue_refund: { label: "Otomatis sampai", value: settings.refund.auto_max_idr, saved: saved.refund.auto_max_idr },
  }[name];
  const changeAuto = (value: number) =>
    onChange(
      {
        apply_discount: { ...settings, discount: { auto_max_pct: value, hard_max_pct: Math.max(value, discount.hard_max_pct) } },
        create_payment_link: { ...settings, order: { auto_max_idr: value } },
        book_courier: { ...settings, shipping: { ...settings.shipping, cost_tolerance_idr: value } },
        issue_refund: { ...settings, refund: { auto_max_idr: value } },
      }[name],
    );
  const control = controlOf(row, settings);
  return (
    <>
      {control === "auto" && <Slider {...auto} max={max} step={step} format={format} onChange={changeAuto} />}
      <Ruler zones={zones} max={max} />
      {name === "apply_discount" && control !== "deny" && (
        <Slider
          label="Paling tinggi, berlaku juga untukmu"
          value={discount.hard_max_pct}
          saved={saved.discount.hard_max_pct}
          max={max}
          step={step}
          format={format}
          isBelow
          onChange={(value) => onChange({ ...settings, discount: { auto_max_pct: Math.min(value, discount.auto_max_pct), hard_max_pct: value } })}
        />
      )}
      <p className="mt-2">{sentenceOf(name, zones)}</p>
    </>
  );
}
