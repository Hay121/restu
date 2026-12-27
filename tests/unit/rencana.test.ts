import { describe, expect, it } from "vitest";
import type { Step } from "@/agent/runtime/history";
import { closedPlan } from "@/agent/runtime/plan";
import type { PlanStep } from "@/db/schema";

const titles = ["Cari produk", "Buat pesanan", "Kirim tautan bayar"];
const plan = (...statuses: PlanStep["status"][]): PlanStep[] => statuses.map((status, index) => ({ title: titles[index] ?? "", status }));
// Satu giliran model beserta hasil tiap tool-nya. Yang diawali "!" gagal, yang diawali "~" ditunda sampai yang sebelumnya diputuskan.
const FAILURES: Record<string, string> = { "!": "POLICY_DENIED", "~": "SKIPPED" };
const turn = (...tools: string[]): Step[] => {
  const calls = tools.map((tool) => ({ id: tool, name: tool.replace(/^[!~]/, ""), args: {} }));
  const resultOf = (id: string) => (FAILURES[id.charAt(0)] ? { ok: false, error: { code: FAILURES[id.charAt(0)] } } : { ok: true });
  return [
    { type: "model", payload: { toolCalls: calls } },
    ...calls.map(({ id, name }) => ({ type: "tool_result", callId: id, toolName: name, payload: resultOf(id) })),
  ] as unknown as Step[];
};
const working = plan("done", "done", "in_progress");

describe("langkah terakhir saat pekerjaan selesai", () => {
  it("ditutup bila semua tool sejak rencana terakhir berhasil", () => {
    expect(closedPlan(working, [...turn("update_plan", "!search_products"), ...turn("update_plan", "create_payment_link"), ...turn("send_customer_message")])).toEqual(
      plan("done", "done", "done"),
    );
  });

  it("dibiarkan bila ada tool yang gagal sejak rencana terakhir, juga di giliran yang sama", () => {
    expect(closedPlan(working, turn("update_plan", "!create_payment_link"))).toEqual(working);
    expect(closedPlan(working, [...turn("update_plan"), ...turn("!create_payment_link"), ...turn("send_customer_message")])).toEqual(working);
  });

  // Misalnya karena angkanya salah tulis. Pelanggannya hanya menerima yang sudah dibetulkan.
  it("balasan yang ditahan server lalu terkirim sesudah ditulis ulang tidak dihitung gagal", () => {
    const held = [...turn("update_plan", "create_payment_link"), ...turn("!send_customer_message")];
    expect(closedPlan(working, [...held, ...turn("send_customer_message")])).toEqual(plan("done", "done", "done"));
    expect(closedPlan(working, held)).toEqual(working);
    expect(closedPlan(working, [...held, ...turn("send_customer_message"), ...turn("!send_customer_message")])).toEqual(working);
  });

  // Aksi kedua di satu giliran menunggu yang pertama diputuskan, lalu dipanggil lagi oleh modelnya.
  it("aksi yang ditunda dihitung berhasil begitu dikerjakan, dan masih terbuka bila tidak pernah dipanggil lagi", () => {
    const asked = turn("update_plan", "apply_discount", "~create_payment_link");
    expect(closedPlan(working, [...asked, ...turn("create_payment_link"), ...turn("send_customer_message")])).toEqual(plan("done", "done", "done"));
    expect(closedPlan(working, [...asked, ...turn("send_customer_message")])).toEqual(working);
  });

  it("dibiarkan bila tidak ada tool yang dijalankan sejak rencana terakhir", () => {
    expect(closedPlan(working, [...turn("create_payment_link"), ...turn("update_plan")])).toEqual(working);
  });

  it("dibiarkan bila percakapannya diserahkan ke pemilik", () => {
    expect(closedPlan(working, [...turn("update_plan"), ...turn("handover_to_human")])).toEqual(working);
  });

  it.each([
    ["masih ada langkah yang menunggu", plan("done", "in_progress", "pending")],
    ["dua langkah sama-sama dikerjakan", plan("done", "in_progress", "in_progress")],
    ["langkah terakhirnya gagal", plan("done", "done", "failed")],
    ["rencananya kosong", []],
  ])("dibiarkan bila %s", (_, steps) => {
    expect(closedPlan(steps, [...turn("update_plan"), ...turn("create_payment_link")])).toEqual(steps);
  });
});
