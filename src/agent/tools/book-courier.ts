import { z } from "zod";
import { BusinessError } from "../../domain/errors.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { planShipment, recordShipment, type ShipmentPlan } from "../../domain/shipping/shipment.ts";
import { bookCourier as bookAt, getPriceAgain, providerOf } from "../../integrations/shipping/index.ts";
import { courierName } from "../../lib/courier.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge } from "../../lib/time.ts";
import type { Decision } from "../policy/decision.ts";
import { courierRule } from "../policy/rules.ts";
import { isUnanswered, once, refundKey } from "../runtime/once.ts";
import { courierLine, destinationLine, goodsLine } from "./card-lines.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

type Problem = { problem: Pick<Extract<Decision, { kind: "DENY" }>, "ruleId" | "reason"> };
type Offer = ShipmentPlan & {
  provider: ReturnType<typeof providerOf>;
  costIdr: number | null;
  idemKey: string;
  isUnanswered: boolean; // Pernah dikirim ke kurirnya, tetapi jawabannya hilang.
};

const savedAs = (idemKey: string) => `kurir:${idemKey}`;

export const bookCourier = defineTool({
  name: "book_courier",
  label: "Pesan kurir",
  description:
    "Memesan kurir untuk pesanan yang sudah lunas, dengan layanan yang dulu dipilih pelanggan. Alamat, isi paket, dan ongkirnya diambil sistem. " +
    "Sesudah ini kabari pelanggan dengan send_customer_message dan isi tracking_for.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "money_out",
  scopes: ["event"],
  source: "kurir",
  async load(tx, { order_code: code }, ctx): Promise<Offer | Problem> {
    const plan = await planShipment(tx, await findOrder(tx, code, reachOf(ctx)), ctx.now);
    if ("problem" in plan) return plan;
    if (await isUnanswered(tx, refundKey(plan.paymentId))) {
      const reason = `Refund ${code} pernah dikirim tetapi belum diketahui hasilnya, jadi barangnya jangan dikirim dulu. Minta pemilik memeriksanya di penyedia pembayaran, dengan ask_owner.`;
      return { problem: { ruleId: "MND-SHIP", reason } };
    }
    // Satu kunci untuk satu percobaan: panggilan yang diulang tidak memanggil dua kurir, tetapi yang batal boleh diganti.
    const idemKey = `${plan.order.id}:${plan.cancelledTimes + 1}`;
    const isLost = await isUnanswered(tx, savedAs(idemKey));
    return { ...plan, provider: providerOf(plan.order.shipping.courier), costIdr: plan.quotedIdr, idemKey, isUnanswered: isLost };
  },
  // Tarif yang dulu disimpan hanya berlaku sehari. Sesudah itu harganya ditanyakan lagi, supaya kenaikannya sampai ke pemilik.
  async lookUp({ facts }) {
    if ("problem" in facts || facts.costIdr !== null) return facts;
    const { order, parcel } = facts;
    const { courier, service } = order.shipping;
    const price = await getPriceAgain({ courier, service, paidIdr: order.shippingCostIdr }, parcel, { mayReplace: !facts.isUnanswered });
    if (price.costIdr === null) throw new BusinessError("SERVICE_GONE", `Kurir ${courierName({ courier, service })} tidak melayani tujuan ini lagi. Tanyakan ke pemilik dengan ask_owner.`);
    return { ...facts, ...price };
  },
  rule({ facts, ctx }) {
    if ("problem" in facts) return { kind: "DENY", ...facts.problem };
    const { order, cancelledTimes, hasLeftStore, isStoppedByStore } = facts;
    return courierRule({ ...priced(facts), paidIdr: order.shippingCostIdr, cancelledTimes, hasLeftStore, isStoppedByStore }, ctx.mandate);
  },
  card({ facts, ctx }) {
    const { order, goods, paidAt, to, costIdr, cancelledTimes } = priced(facts);
    const { address, courier, service } = order.shipping;
    return {
      title: `Pesan kurir untuk pesanan ${order.code}`,
      button: "Pesan kurir",
      risk: "sedang",
      undo: "Bisa dibatalkan selama paketnya belum dijemput.",
      impact: [
        goodsLine(goods),
        destinationLine({ recipient: to.name, ...address }),
        courierLine({ courier, service }),
        { label: "Ongkir", ...(costIdr !== order.shippingCostIdr && { before: formatRupiah(order.shippingCostIdr) }), after: formatRupiah(costIdr) },
      ],
      evidence: [...(paidAt ? [`Dibayar ${formatAge(paidAt, ctx.now)}`] : []), ...(cancelledTimes > 0 ? [`Kurirnya sudah batal ${cancelledTimes} kali`] : [])],
      form: null,
    };
  },
  callOut({ facts, ctx }) {
    const { order, provider, goods, from, to, idemKey } = priced(facts);
    const { courier, service } = order.shipping;
    const items = goods.map(({ name, qty, weightGram, valueIdr }) => ({ name, qty, weightGram, valueIdr }));
    const book = (mayReplace: boolean) => () => bookAt(provider, { orderCode: order.code, courier, service, from, to, items, idemKey }, { mayReplace });
    return once(ctx.tenantId, savedAs(idemKey), book(true), book(false));
  },
  async run(tx, { facts, external: { provider, providerRef, waybill }, ctx: { tenantId } }) {
    const { order, costIdr } = priced(facts);
    const { courier, service } = order.shipping;
    const isExpected = await recordShipment(tx, { tenantId, order, booking: { provider, providerRef, courier, service, waybill, costIdr } });
    return {
      ...(provider === "mock" && { simulated: true }),
      order_code: order.code,
      courier,
      service,
      cost_idr: costIdr,
      waybill,
      ...(!isExpected && { note: "Pesanannya berubah selagi kurirnya dipesan, misalnya dananya baru dikembalikan. Beri tahu pemilik dengan ask_owner." }),
    };
  },
  describe({ order_code }, output) {
    if (!output) return `Kurir untuk ${order_code}`;
    return `Kurir ${courierName(output)} untuk ${output.order_code}, ongkir ${formatRupiah(output.cost_idr)}${output.waybill ? `, resi ${output.waybill}` : ""}`;
  },
});

// rule sudah melarang yang bermasalah dan lookUp sudah mengisi harganya, jadi langkah sesudahnya selalu lengkap.
function priced(facts: Offer | Problem) {
  if ("problem" in facts || facts.costIdr === null) throw new Error("Rencana pengirimannya belum lengkap.");
  return { ...facts, costIdr: facts.costIdr };
}
