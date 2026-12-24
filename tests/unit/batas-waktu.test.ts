import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { CHAIN_SECONDS } from "@/agent/llm/chain";
import { BUSY_WAIT_SECONDS } from "@/agent/runtime/advance";
import { LOCK_SECONDS } from "@/agent/runtime/locks";
import { QUIET_SECONDS, WORK_SECONDS } from "@/agent/runtime/triggers";

// Batas waktu tersebar di beberapa berkas, padahal harus saling cocok. Tes ini gagal bila salah satunya diubah sendirian.

// Kalau rantai model bisa lebih lama daripada kunci, pekerja lain mengira run-nya ditinggal dan ikut mengerjakan.
it("rantai model dan masa tunggu selesai sebelum kunci run lepas", () => {
  expect(Math.max(CHAIN_SECONDS, BUSY_WAIT_SECONDS) + 20).toBeLessThanOrEqual(LOCK_SECONDS);
});

// Vercel mematikan fungsi yang melewati maxDuration tanpa memberi kesempatan menutup run.
it.each(["sim/messages", "sync"])("semua pekerjaan selesai sebelum rute %s dimatikan", (route) => {
  const source = readFileSync(`src/app/api/${route}/route.ts`, "utf8");
  const maxDuration = Number(/maxDuration = (\d+)/.exec(source)?.[1]);
  // Jeda sebelum mulai, waktu kerja, lalu satu giliran model yang dimulai tepat sebelum waktunya habis.
  expect(QUIET_SECONDS + WORK_SECONDS + CHAIN_SECONDS).toBeLessThanOrEqual(maxDuration);
});
