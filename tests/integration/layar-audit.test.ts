import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { workOn } from "@/agent/runtime/triggers";
import type { AuditAction } from "@/domain/audit/actions";
import { readAuditQuery } from "@/domain/audit/filter";
import { listAudit, listAuditActions } from "@/domain/audit/list";
import { recordAudit } from "@/domain/audit/record";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { freshStore } from "./agent-helpers";
import { owner, unguarded } from "./helpers";

const { storeId, inStore, say, decide } = freshStore();
const list = (params: Record<string, string> = {}) => inStore((tx) => listAudit(tx, readAuditQuery(params)));
const seqsOf = ({ entries }: Awaited<ReturnType<typeof list>>) => entries.map(({ seq }) => seq);
const summariesOf = ({ entries }: Awaited<ReturnType<typeof list>>) => entries.map(({ summary }) => summary);
const write = (summary: string, createdAt = new Date()) =>
  inStore((tx) => recordAudit(tx, { tenantId: storeId(), actorType: "system", action: "order.courier_note", entityType: "order", entityId: randomUUID(), summary, createdAt }));
async function answer(text: string, name?: string) {
  const conversation = { tenantId: storeId(), ...(await say(text, name)) };
  await workOn(conversation);
  return conversation;
}

describe("daftar audit", () => {
  it("yang terbaru di atas, dengan pelaku, sebutan aksinya, dan apa yang dibicarakan", async () => {
    const { conversationId } = await answer(FIRST_SCENARIO.text);
    const { entries, total, older } = await list();
    expect(entries.map(({ seq }) => seq)).toEqual(entries.map((_, index) => total - index));
    expect(older).toBeNull();
    expect(entries).toContainEqual(expect.objectContaining({ action: "order.billed", label: "Tagihan dibuat", actor: "agent", isApproved: false, orderCode: "KTH-1016" }));
    expect(entries).toContainEqual(expect.objectContaining({ action: "message.received", label: "Pesan masuk", actor: "customer", entityId: conversationId, customerName: "Sari Wulandari" }));
    expect(entries.at(-1)).toMatchObject({ seq: 1, action: "sandbox.created", label: "Toko demo dibuat", actor: "system", orderCode: null, customerName: null });
  });

  it("membedakan aksi yang direstui, dan mencatat keputusan pemiliknya", async () => {
    const conversation = await answer(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    await decide({ kind: "approve" });
    await workOn(conversation);
    const { entries } = await list();
    expect(entries).toContainEqual(expect.objectContaining({ action: "order.discounted", actor: "agent", isApproved: true, orderCode: "KTH-1016" }));
    expect(entries).toContainEqual(expect.objectContaining({ action: "approval.approved", label: "Disetujui", actor: "owner" }));
  });

  it("bisa disaring menurut pelaku, aksi, atau keduanya, dan jumlahnya ikut saringan", async () => {
    await answer(FIRST_SCENARIO.text);
    expect(await list({ pelaku: "customer" })).toMatchObject({ total: 1, entries: [{ action: "message.received" }] });
    expect(await list({ aksi: "order.billed" })).toMatchObject({ total: 1, entries: [{ action: "order.billed" }] });
    expect(await list({ pelaku: "agent", aksi: "order.billed" })).toMatchObject({ total: 1 });
    expect(await list({ pelaku: "owner", aksi: "order.billed" })).toMatchObject({ total: 0, entries: [], older: null });
  });

  it("tanggalnya menurut WIB, dari tengah malam sampai tengah malam berikutnya", async () => {
    await write("kemarin 23.59", new Date("2026-06-09T16:59:59.999Z"));
    await write("hari itu 00.00", new Date("2026-06-09T17:00:00.000Z"));
    await write("hari itu 23.59", new Date("2026-06-10T16:59:59.999Z"));
    await write("besoknya 00.00", new Date("2026-06-10T17:00:00.000Z"));
    expect(summariesOf(await list({ dari: "2026-06-10", sampai: "2026-06-10" }))).toEqual(["hari itu 23.59", "hari itu 00.00"]);
    expect(summariesOf(await list({ sampai: "2026-06-09" }))).toEqual(["kemarin 23.59"]);
    expect(summariesOf(await list({ dari: "2026-06-11", sampai: "2026-06-11" }))).toEqual(["besoknya 00.00"]);
    expect(summariesOf(await list({ dari: "2026-06-11", aksi: "order.courier_note" }))).toEqual(["besoknya 00.00"]);
  });

  it("halaman berikutnya meneruskan dari nomor terakhir, walau sementara itu ada catatan baru", async () => {
    await inStore(async (tx) => {
      for (let count = 2; count <= 65; count += 1) await recordAudit(tx, { tenantId: storeId(), actorType: "system", action: "order.courier_note", entityType: "order", entityId: randomUUID(), summary: `Kabar ${count}` });
    });
    const first = await list();
    expect(first).toMatchObject({ total: 65, older: 36 });
    expect(seqsOf(first)).toEqual(Array.from({ length: 30 }, (_, index) => 65 - index));
    await write("menyela");
    const second = await list({ sebelum: `${first.older}` });
    expect(seqsOf(second)).toEqual(Array.from({ length: 30 }, (_, index) => 35 - index));
    expect(second).toMatchObject({ total: 66, older: 6 });
    const last = await list({ sebelum: `${second.older}` });
    expect(seqsOf(last)).toEqual([5, 4, 3, 2, 1]);
    expect(last.older).toBeNull();
  });

  it("halaman yang pas penuh tidak menjanjikan halaman berikutnya", async () => {
    await inStore(async (tx) => {
      for (let count = 0; count < 30; count += 1) await recordAudit(tx, { tenantId: storeId(), actorType: "customer", action: "message.received", entityType: "conversation", entityId: randomUUID(), summary: "Pesan pelanggan masuk" });
    });
    const page = await list({ pelaku: "customer" });
    expect(page).toMatchObject({ total: 30, older: null });
    expect(page.entries).toHaveLength(30);
  });

  it("pilihan aksinya hanya yang pernah terjadi di toko ini, ditambah yang sedang dipilih", async () => {
    const choices = (chosen: AuditAction | null = null) => inStore((tx) => listAuditActions(tx, chosen));
    expect(await choices()).toEqual([{ action: "sandbox.created", label: "Toko demo dibuat" }]);
    await say("Halo");
    expect((await choices()).map(({ label }) => label)).toEqual(["Toko demo dibuat", "Pesan masuk"]);
    expect((await choices("order.refunded")).map(({ label }) => label)).toEqual(["Toko demo dibuat", "Pesan masuk", "Refund dibuat"]);
    expect(await choices("message.received")).toHaveLength(2);
  });

  it("catatan yang diselipkan tanpa rantai tetap terlihat, di paling atas", async () => {
    await say("Halo");
    await unguarded((tx) => tx`insert into audit_log (tenant_id, actor_type, action, entity_type, entity_id, summary) values (${storeId()}, 'owner', 'order.paid', 'order', ${randomUUID()}, 'selipan')`);
    expect((await list()).entries.map(({ seq, summary }) => [seq, summary])).toEqual([[null, "selipan"], [2, "Pesan pelanggan masuk"], [1, expect.stringContaining("Toko demo")]]);
  });
});
