import type { Action, OwnerSettings } from "@/agent/mandate/view";
import { formatRupiah } from "@/lib/money";
import type { Zone } from "@/ui/ruler";
import { controlOf, isRanged, RANGES, zonesOf, type ActionRow, type Control, type RangedAction } from "./zones";

// Aturan yang sedang diatur, dalam kata-kata Restu sendiri: apa yang ia kerjakan, tanyakan, dan tidak pernah lakukan.
export type ReadBack = Record<Control, string[]>;

const PHRASE: Record<Action, Record<Control, string>> = {
  send_customer_message: { auto: "membalas pelanggan", ask: "balasan ke pelanggan", deny: "" },
  upsert_draft_order: { auto: "mencatat pesanan", ask: "pesanan baru", deny: "mencatat pesanan" },
  apply_discount: { auto: "memberi diskon", ask: "diskon", deny: "memberi diskon" },
  create_payment_link: { auto: "menagih", ask: "tagihan", deny: "menagih" },
  book_courier: { auto: "memesan kurir", ask: "pesanan kurir", deny: "memesan kurir" },
  cancel_order: { auto: "membatalkan pesanan yang belum dibayar", ask: "pembatalan", deny: "membatalkan pesanan" },
  issue_refund: { auto: "mengembalikan uang", ask: "refund", deny: "mengembalikan uang" },
  create_document: { auto: "membuat kuitansi", ask: "kuitansi", deny: "membuat kuitansi" },
  send_bulk_messages: { auto: "", ask: "pesan massal", deny: "mengirim pesan massal" },
};

export function readBack(rows: ActionRow[], settings: OwnerSettings): ReadBack {
  const said: ReadBack = { auto: [], ask: [], deny: [] };
  for (const row of rows) {
    const control = controlOf(row, settings);
    if (row.name === "book_courier" && control === "auto") {
      // Yang diukur mistarnya hanya kenaikan ongkirnya. Kurir yang harganya tetap selalu dipesan sendiri.
      const { cost_tolerance_idr: tolerance } = settings.shipping;
      said.auto.push(PHRASE.book_courier.auto);
      said.ask.push(tolerance > 0 ? `ongkir yang naik lebih dari ${formatRupiah(tolerance)}` : "ongkir yang naik");
    } else if (isRanged(row.name)) {
      for (const zone of zonesOf(row, settings)) said[zone.control].push(phraseOf(row.name, zone));
    } else {
      said[control].push(PHRASE[row.name][control]);
    }
  }
  said.deny.push("percaya foto bukti transfer"); // Terkunci untuk siapa pun, jadi selalu disebut.
  return said;
}

function phraseOf(name: RangedAction, { control, from, upTo }: Zone): string {
  const { format } = RANGES[name];
  const phrase = PHRASE[name][control];
  if (upTo === null) return from > 0 ? `${phrase} di atas ${format(from)}` : phrase;
  return from > 0 ? `${phrase} ${from}–${format(upTo)}` : `${phrase} sampai ${format(upTo)}`;
}
