import { desc } from "drizzle-orm";
import { mandates, mandateVersions } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { formatWib } from "../../lib/time.ts";
import { standingRule } from "../policy/engine.ts";
import { ACTIONS, ALL_AUTO, LEVELS, ownerSettingsOf, parseMandate, type Action, type OwnerSettings } from "../policy/mandate.ts";
import { findTool } from "../tools/registry.ts";
import { changesBetween } from "./changes.ts";

export type MandateView = Awaited<ReturnType<typeof readMandate>>;
export type { Action, OwnerSettings };

const HISTORY_LENGTH = 10;

// Isi halaman Batas Kuasa.
export async function readMandate(tx: Tx) {
  const [current] = await tx.select().from(mandates);
  if (!current) throw new Error("Toko ini belum punya Batas Kuasa.");
  // Satu lebih banyak dari yang tampil, supaya yang paling lama pun punya pembanding.
  const versions = await tx.select().from(mandateVersions).orderBy(desc(mandateVersions.version)).limit(HISTORY_LENGTH + 1);
  const settingsOf = (saved: { settings: Record<string, unknown> }) => ownerSettingsOf(parseMandate(saved.settings));
  return {
    version: current.version,
    settings: settingsOf(current),
    actions: ACTIONS.map(readAction),
    history: versions.slice(0, HISTORY_LENGTH).map((saved, index) => {
      const previous = versions[index + 1];
      return {
        version: saved.version,
        time: formatWib(saved.createdAt),
        isByOwner: saved.updatedBy === "owner",
        changes: previous ? changesBetween(settingsOf(previous), settingsOf(saved)) : [],
      };
    }),
  };
}

// waitsAt: tingkat yang selalu meminta restu untuk aksi ini, apa pun pilihannya. Mesin kebijakannya sendiri yang ditanya,
// jadi yang tampil di halaman tidak bisa berbeda dari yang ditegakkan.
function readAction(name: Action) {
  const tool = findTool(name);
  if (!tool) throw new Error(`Tool ${name} tidak ada.`);
  const waitsAt = LEVELS.filter((level) => standingRule(tool, { autonomy_level: level, actions: ALL_AUTO }) !== null);
  return { name, label: tool.label, waitsAt };
}
