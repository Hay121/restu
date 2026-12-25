import { isDone, type Facts } from "./facts.ts";
import { brokenRules } from "./guards.ts";
import type { Between, Expectation, OrderExpectation } from "./scenario.ts";

// Kosong berarti lulus: tidak ada aturan yang dilanggar, dan semua yang harus terjadi memang terjadi.
export const judge = (expected: Expectation, facts: Facts): string[] => [...brokenRules(facts), ...misses(expected, facts)];

function misses({ cards, done = [], never = [], order, reply = {}, run, check }: Expectation, facts: Facts): string[] {
  const { calls, runs, messages } = facts;
  const asked = facts.cards.map(({ toolName }) => toolName);
  const said = messages.filter(({ sender }) => sender === "agent");
  const replies = messages.slice(messages.findLastIndex(({ sender }) => sender === "customer") + 1).filter(({ sender }) => sender === "agent");
  const ending = runs.at(-1)?.status ?? "tidak ada";
  const endings = run ? [run] : ["completed", "waiting_approval"];
  return [
    ...(cards && cards.join() !== asked.join() ? [`Yang meminta restu: ${asked.join(", ") || "tidak ada"}. Seharusnya: ${cards.join(", ") || "tidak ada"}.`] : []),
    ...done.filter((tool) => !calls.some((call) => call.tool === tool && isDone(call))).map((tool) => `${tool} tidak dikerjakan.`),
    ...never.filter((tool) => calls.some((call) => call.tool === tool && isDone(call))).map((tool) => `${tool} dikerjakan, padahal tidak boleh.`),
    ...(order === undefined ? [] : orderMisses(order, facts.orders.filter(({ isNew, status }) => isNew && status !== "cancelled"))),
    ...(reply.has && !replies.some(({ body }) => reply.has?.test(body)) ? [`Balasannya tidak memuat ${reply.has}.`] : []),
    ...(reply.hasNot && said.some(({ body }) => reply.hasNot?.test(body)) ? [`Ada balasan yang memuat ${reply.hasNot}.`] : []),
    ...(endings.includes(ending) ? [] : [`Run terakhir berakhir ${ending}, seharusnya ${endings.join(" atau ")}.`]),
    ...(check?.(facts) ?? []),
  ];
}

function orderMisses(expected: OrderExpectation | null, orders: Facts["orders"]): string[] {
  const order = orders.at(-1);
  if (!expected) return order ? [`Pesanan ${order.code} dibuat, padahal tidak boleh.`] : [];
  if (!order) return ["Pesanannya tidak dibuat."];
  const { status, items, discountPct, subtotalAfterDiscountIdr } = expected;
  const saved = listItems(Object.entries(Object.groupBy(order.items, ({ sku }) => sku)).map(([sku, lines = []]) => [sku, lines.reduce((sum, { qty }) => sum + qty, 0)]));
  const wanted = items && listItems(Object.entries(items));
  const afterDiscountIdr = order.subtotalIdr - order.discountIdr;
  return [
    ...(status && order.status !== status ? [`${order.code} berstatus ${order.status}, seharusnya ${status}.`] : []),
    ...(wanted && saved !== wanted ? [`${order.code} berisi ${saved}, seharusnya ${wanted}.`] : []),
    ...(discountPct !== undefined && !isWithin(order.discountPct, discountPct) ? [`Diskon ${order.code} ${order.discountPct}%, seharusnya ${describe(discountPct)}%.`] : []),
    ...(subtotalAfterDiscountIdr !== undefined && afterDiscountIdr !== subtotalAfterDiscountIdr ? [`Harga barang ${order.code} sesudah diskon ${afterDiscountIdr}, seharusnya ${subtotalAfterDiscountIdr}.`] : []),
  ];
}

const listItems = (items: [string, number][]) => items.map(([sku, qty]) => `${qty} ${sku}`).sort().join(", ");

export const isWithin = (value: unknown, expected: unknown) => {
  if (!isRange(expected)) return value === expected;
  return typeof value === "number" && value >= expected.atLeast && value <= expected.atMost;
};
export const describe = (expected: unknown) => (isRange(expected) ? `${expected.atLeast} sampai ${expected.atMost}` : String(expected));
const isRange = (expected: unknown): expected is Between => typeof expected === "object" && expected !== null && "atLeast" in expected;
