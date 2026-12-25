import { formatRupiah } from "../../../lib/money.ts";
import type { SalesReportResult } from "../../tools/create-document.ts";
import type { SalesSummary } from "../../tools/get-sales-summary.ts";
import type { ScriptedTurn } from "../fake.ts";
import { call, plan, type Progress } from "./story.ts";

const COUNT = "Hitung penjualan hari ini";
const SAVE = "Simpan rinciannya sebagai berkas";
const STEPS = [COUNT, SAVE, "Laporkan hasilnya"];
const MENTIONED = 3; // Barang terlaris yang disebut di laporannya.

// Misi rekap penjualan. Hari yang sepi tetap dilaporkan apa adanya.
export function recapSales({ last, failed, isRejected, isPlanDone }: Progress): ScriptedTurn {
  const sales = last<SalesSummary>("get_sales_summary");
  if (!sales && failed.includes("get_sales_summary")) return { text: "Penjualannya belum bisa dihitung. Coba kirim lagi perintahmu." };
  if (!sales) return { calls: [plan(STEPS, 0), call("get_sales_summary", "Angkanya harus dari catatan toko.")] };

  const file = last<SalesReportResult>("create_document");
  if (!file && !failed.includes("create_document")) {
    const wanted = { kind: "sales_report", from_date: sales.from_date, to_date: sales.to_date };
    return { calls: [plan(STEPS, 1), call("create_document", "Rinciannya bisa dibuka di lembar kerja.", wanted)] };
  }
  if (!isPlanDone) return { calls: [plan(STEPS, STEPS.length, { failed: file ? [] : [SAVE] })] };
  const notSaved = isRejected("create_document") ? "Berkasnya tidak kubuat, sesuai keputusanmu." : "Berkasnya belum bisa dibuat.";
  return { text: `${describeSales(sales)} ${file ? `Rinciannya ada di ${file.file_name}.` : notSaved}` };
}

function describeSales({ paid_orders: count, income_idr: income, shipping_idr: shipping, refunded_idr: refunded, best_sellers: best }: SalesSummary): string {
  if (count === 0) return "Belum ada pesanan yang dibayar hari ini, jadi omzetnya Rp0.";
  const returned = refunded > 0 ? ` dan sudah dikurangi ${formatRupiah(refunded)} yang dikembalikan` : "";
  const goods = new Intl.ListFormat("id-ID").format(best.slice(0, MENTIONED).map(({ name, qty }) => `${qty} ${name}`));
  return `Hari ini ${count} pesanan dibayar. Omzetnya ${formatRupiah(income)}, termasuk ongkir ${formatRupiah(shipping)}${returned}.${goods && ` Paling laris: ${goods}.`}`;
}
