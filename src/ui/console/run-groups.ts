import type { RunGroupKey } from "@/agent/trace/runs";

export type RunGroup = { key: RunGroupKey; address: string; tab: string; empty: string };

// Saringan Jejak menurut siapa yang ikut menentukan hasilnya. Syaratnya ada di src/agent/trace/runs.ts.
export const RUN_GROUPS: RunGroup[] = [
  { key: "waiting", address: "menunggu", tab: "Menunggu", empty: "Tidak ada yang sedang menunggu keputusanmu." },
  { key: "decided", address: "diputuskan", tab: "Diputuskan", empty: "Belum ada yang kamu putuskan." },
  { key: "denied", address: "larangan", tab: "Dilarang", empty: "Belum ada yang ditahan aturan." },
  { key: "stopped", address: "terhenti", tab: "Terhenti", empty: "Tidak ada pekerjaan yang gagal atau dihentikan." },
];

export const groupOf = (address: unknown) => RUN_GROUPS.find((group) => group.address === address) ?? null;
