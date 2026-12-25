import { files } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { describeRange, salesToCsv, type Sales } from "../store/sales.ts";

export const salesReportName = ({ from, to }: Sales["range"]) => `rekap-penjualan-${[...new Set([from, to])].join("-sampai-")}.csv`;

type Maker = { tenantId: string; runId: string; approvalId: string | null };

// Rekap menjadi berkas CSV milik misi yang membuatnya. Hasilnya nama berkasnya.
export async function saveSalesReport(tx: Tx, { tenantId, runId, approvalId }: Maker, sales: Sales): Promise<string> {
  const name = salesReportName(sales.range);
  await tx.insert(files).values({ tenantId, kind: "report", runId, name, mime: "text/csv; charset=utf-8", content: Buffer.from(salesToCsv(sales)) });
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    actorId: runId,
    action: "report.created",
    entityType: "run",
    entityId: runId,
    summary: `Rekap penjualan ${describeRange(sales.range)} dibuat`,
    ...(approvalId && { data: { approval_id: approvalId } }),
  });
  return name;
}
