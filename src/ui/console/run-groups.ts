import type { RunRow } from "@/agent/trace/runs";

export type RunGroup = { key: string; tab: string; empty: string; holds: (run: RunRow) => boolean };

const DECIDED: RunRow["approvals"][number]["status"][] = ["approved", "edited_approved", "rejected"]; // Yang kedaluwarsa tidak diputuskan siapa pun.

// Saringan Jejak menurut siapa yang ikut menentukan hasilnya. Satu pekerjaan bisa masuk lebih dari satu.
export const RUN_GROUPS: RunGroup[] = [
  { key: "menunggu", tab: "Menunggu", empty: "Tidak ada yang sedang menunggu keputusanmu.", holds: ({ status }) => status === "waiting_approval" },
  { key: "diputuskan", tab: "Diputuskan", empty: "Belum ada yang kamu putuskan.", holds: ({ approvals }) => approvals.some(({ status }) => DECIDED.includes(status)) },
  { key: "larangan", tab: "Dilarang", empty: "Belum ada yang ditahan aturan.", holds: ({ isDenied }) => isDenied },
  { key: "terhenti", tab: "Terhenti", empty: "Tidak ada pekerjaan yang gagal atau dihentikan.", holds: ({ status }) => status === "failed" || status === "cancelled" },
];

export const groupOf = (key: unknown) => RUN_GROUPS.find((group) => group.key === key) ?? null;

// Selesai tanpa kartu restu dan tanpa larangan: pekerjaan yang tidak menyita waktu pemilik.
export const isUnaided = ({ status, approvals, isDenied }: RunRow) => status === "completed" && approvals.length === 0 && !isDenied;
