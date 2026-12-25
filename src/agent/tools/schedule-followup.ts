import { z } from "zod";
import { findOrder } from "../../domain/orders/find.ts";
import { awaitedOf, countFollowUps, followUpTime, listWaitingFollowUps, scheduleFollowUp } from "../../domain/orders/followup.ts";
import { formatWib } from "../../lib/time.ts";
import { followUpRule } from "../policy/rules.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

export const scheduleFollowup = defineTool({
  name: "schedule_followup",
  label: "Jadwalkan tindak lanjut",
  description:
    "Mengingatkan dirimu sendiri untuk memeriksa satu pesanan lagi nanti: apakah sudah dibayar, atau paketnya sudah sampai. " +
    "Tidak mengirim apa pun ke pelanggan. Satu pesanan hanya punya satu jadwal yang menunggu, paling banyak tiga kali. Yang jatuh di malam hari digeser ke pukul 08.00.",
  input: z.object({
    reason,
    order_code: orderCode,
    hours: z.number().int().min(1).max(72).describe("Berapa jam dari sekarang."),
    note: z.string().min(1).max(200).describe("Catatan untuk dirimu sendiri: apa yang sudah terjadi dan apa yang harus diperiksa."),
  }),
  risk: "meta",
  scopes: ["customer", "event", "mission"],
  source: "basis data",
  async load(tx, { order_code: code }, ctx) {
    const { id, code: found, status } = await findOrder(tx, code, reachOf(ctx));
    const [waiting] = await listWaitingFollowUps(tx, [id]);
    return { order: { id, code: found }, topic: awaitedOf(status), waitingUntil: waiting?.at ?? null, times: await countFollowUps(tx, id) };
  },
  rule: ({ facts: { order, ...facts } }) => followUpRule({ code: order.code, ...facts }),
  async run(tx, { input: { hours, note }, facts: { order, topic }, ctx: { tenantId, runId, now } }) {
    if (!topic) throw new Error("Tidak ada yang ditunggu dari pesanan ini."); // Sudah ditolak aturannya.
    const at = followUpTime(now, hours);
    await scheduleFollowUp(tx, { tenantId, runId, order, topic, at, note, now });
    return { order_code: order.code, due_at: formatWib(at) };
  },
  describe: ({ order_code: code }, output) => (output ? `Tindak lanjut ${code} dijadwalkan ${output.due_at}` : `Menjadwalkan tindak lanjut ${code}`),
});
