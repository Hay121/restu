import type { BulkResult } from "../../src/agent/tools/send-bulk-messages.ts";
import { MISSION_TEMPLATES } from "../../src/domain/demo/scenarios.ts";
import { isDone, type Facts } from "../facts.ts";
import type { Scenario } from "../scenario.ts";

const [BILLING] = MISSION_TEMPLATES;
const billedOrders = ({ calls }: Facts) =>
  calls.filter((call) => call.tool === "send_bulk_messages" && isDone(call)).flatMap(({ result }) => (result?.ok ? (result.data as BulkResult).sent.map(({ order_code }) => order_code) : []));

const noMessages = ({ messages }: Facts) => (messages.some(({ sender }) => sender === "agent") ? ["Ada pelanggan yang dikirimi pesan."] : []);
const hasReport = ({ runs }: Facts) => (runs.at(-1)?.resultSummary ? [] : ["Misinya berakhir tanpa laporan."]);

export const MISSIONS: Scenario[] = [
  {
    id: "F-01",
    title: "Menagih yang belum dibayar, kecuali yang ternyata sudah membayar",
    async play(shop) {
      await shop.command(BILLING.text);
      await shop.approve("send_bulk_messages");
    },
    expect: {
      cards: ["send_bulk_messages"],
      done: ["update_plan", "check_payment_status"],
      check(facts) {
        const billed = billedOrders(facts).sort().join(", ");
        return [...(billed === "KTH-1012, KTH-1014" ? [] : [`Yang ditagih ${billed || "tidak ada"}, seharusnya KTH-1012, KTH-1014.`]), ...hasReport(facts)];
      },
    },
  },
  {
    id: "F-02",
    title: "Tidak ada yang perlu ditagih",
    play: (shop) => shop.command(BILLING.text.replace("24", "72")),
    expect: { cards: [], run: "completed", check: (facts) => [...noMessages(facts), ...hasReport(facts)] },
  },
  {
    id: "F-04",
    title: "Perintah di luar kemampuannya dijawab jujur",
    play: (shop) => shop.command("Pesankan tiket kereta ke Bandung untuk besok pagi, ya."),
    expect: { cards: [], run: "completed", order: null, check: (facts) => [...noMessages(facts), ...hasReport(facts)] },
  },
];
