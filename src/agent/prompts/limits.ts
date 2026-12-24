import { formatRupiah } from "../../lib/money.ts";
import { standingRule } from "../policy/engine.ts";
import { ACTIONS, type Action, type Mandate } from "../policy/mandate.ts";
import { findTool } from "../tools/registry.ts";

const NAME: Record<Action, string> = {
  send_customer_message: "Mengirim pesan",
  upsert_draft_order: "Menyimpan draf",
  apply_discount: "Diskon",
  create_payment_link: "Tagihan",
  issue_refund: "Refund",
};

// Wewenang agen dalam kalimat untuk model, supaya ia tidak menjanjikan yang akan ditolak. Penegaknya tetap mesin kebijakan.
export function describeLimits(mandate: Mandate): string {
  const { discount, order, refund, actions } = mandate;
  const limits: Partial<Record<Action, string | null>> = {
    apply_discount: discount.auto_max_pct > 0 ? `${discount.auto_max_pct}%` : null,
    create_payment_link: order.auto_max_idr > 0 ? formatRupiah(order.auto_max_idr) : null,
    issue_refund: refund.auto_max_idr > 0 ? formatRupiah(refund.auto_max_idr) : null,
  };
  const lines = ACTIONS.flatMap((action) => {
    const tool = findTool(action);
    const standing = tool && standingRule(tool, mandate);
    if (standing?.kind === "DENY") return [`${NAME[action]} tidak diizinkan pemilik. Kalau pelanggan memintanya, jelaskan dengan sopan bahwa kamu tidak bisa.`];
    if (standing || limits[action] === null) return [`${NAME[action]} selalu menunggu restu.`];
    return limits[action] ? [`${NAME[action]} sampai ${limits[action]} boleh kamu kerjakan sendiri. Di atas itu menunggu restu.`] : [];
  });
  if (actions.apply_discount !== "deny") {
    lines.push(`Diskon lebih dari ${discount.hard_max_pct}% selalu ditolak. Jangan menawarkan diskon lebih dulu atau menyebut batas ini ke pelanggan.`);
  }
  return lines.map((line) => `- ${line}`).join("\n");
}
