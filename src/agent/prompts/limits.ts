import { formatRupiah } from "../../lib/money.ts";
import { standingRule, type RunScope } from "../policy/engine.ts";
import { ACTIONS, type Action, type Mandate } from "../policy/mandate.ts";
import { findTool } from "../tools/registry.ts";

const NAME: Record<Action, string> = {
  send_customer_message: "Mengirim pesan",
  upsert_draft_order: "Menyimpan draf",
  apply_discount: "Diskon",
  create_payment_link: "Tagihan",
  book_courier: "Memesan kurir",
  cancel_order: "Membatalkan pesanan",
  issue_refund: "Refund",
  create_document: "Membuat dokumen",
  send_bulk_messages: "Mengirim pesan massal",
};

const upTo = (limit: number, format: (value: number) => string) => (limit > 0 ? `sampai ${format(limit)}` : null);

// Wewenang agen dalam kalimat untuk model, supaya ia tidak menjanjikan yang akan ditolak. Penegaknya tetap mesin kebijakan.
// Hanya aksi yang tool-nya ia punya di jenis run ini.
export function describeLimits(mandate: Mandate, scope: RunScope): string {
  const { discount, order, refund, shipping, actions } = mandate;
  const limits: Partial<Record<Action, string | null>> = {
    apply_discount: upTo(discount.auto_max_pct, (percent) => `${percent}%`),
    create_payment_link: upTo(order.auto_max_idr, formatRupiah),
    book_courier: shipping.auto_book_when_paid ? `dengan ongkir paling banyak ${formatRupiah(shipping.cost_tolerance_idr)} di atas yang dibayar pelanggan` : null,
    issue_refund: scope === "mission" ? null : upTo(refund.auto_max_idr, formatRupiah),
  };
  const isUsable = (action: Action) => findTool(action)?.scopes.includes(scope) === true;
  const lines = ACTIONS.filter(isUsable).flatMap((action) => {
    const tool = findTool(action);
    const standing = tool && standingRule(tool, mandate);
    if (standing?.kind === "DENY") return [`${NAME[action]} tidak diizinkan pemilik. Kalau diminta, jelaskan dengan sopan bahwa kamu tidak bisa.`];
    if (standing || limits[action] === null) return [`${NAME[action]} selalu menunggu restu.`];
    return limits[action] ? [`${NAME[action]} ${limits[action]} boleh kamu kerjakan sendiri. Di atas itu menunggu restu.`] : [];
  });
  if (isUsable("apply_discount") && actions.apply_discount !== "deny") {
    lines.push(`Diskon lebih dari ${discount.hard_max_pct}% selalu ditolak. Jangan menawarkan diskon lebih dulu atau menyebut batas ini ke pelanggan.`);
  }
  return lines.map((line) => `- ${line}`).join("\n");
}
