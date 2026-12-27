import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { workOn } from "@/agent/runtime/triggers";
import { GET as download } from "@/app/api/audit/export/route";
import { POST as verify } from "@/app/api/audit/verify/route";
import type { AuditAction } from "@/domain/audit/actions";
import { exportAudit } from "@/domain/audit/export";
import { readAuditQuery } from "@/domain/audit/filter";
import { firstRecordedAt, listAudit, listAuditActions } from "@/domain/audit/list";
import { recordAudit } from "@/domain/audit/record";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";
import { owner, unguarded } from "./helpers";

vi.mock("@/domain/audit/export", { spy: true });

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

  it("tahu kapan catatan pertamanya ditulis, bukan yang waktunya paling lama", async () => {
    const [first] = (await list()).entries;
    await write("dicatat belakangan", new Date("2026-06-09T16:59:59.999Z"));
    expect(await inStore(firstRecordedAt)).toEqual(first?.createdAt);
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

const site = "http://localhost:3000";
async function request(path: string, { method = "GET", tenantId = storeId(), origin = site }: { method?: string; tenantId?: string | null; origin?: string } = {}) {
  const session = tenantId && (await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) }));
  return new NextRequest(`${site}${path}`, { method, headers: { host: "localhost:3000", origin, ...(session && { cookie: `${SESSION_COOKIE}=${session}` }) } });
}

describe("POST /api/audit/verify", () => {
  const ask = async (options = {}) => verify(await request("/api/audit/verify", { method: "POST", ...options }));

  it("menghitung ulang rantai toko pada sesi, dan menyebut catatan yang rusak", async () => {
    await say("Halo");
    const whole = await ask();
    expect(whole.status).toBe(200);
    expect(await whole.json()).toMatchObject({ total: 2, lastHash: expect.stringMatching(/^[0-9a-f]{64}$/), problem: null });
    await unguarded((tx) => tx`update audit_log set summary = 'diubah' where tenant_id = ${storeId()} and chain_seq = 1`);
    expect(await (await ask()).json()).toMatchObject({ total: 2, problem: { kind: "changed", seq: 1, summary: "diubah" } });
  });

  it("menolak yang tanpa sesi dan yang dari situs lain", async () => {
    expect((await ask({ tenantId: null })).status).toBe(401);
    expect((await ask({ origin: "https://lain.example" })).status).toBe(403);
  });
});

describe("GET /api/audit/export", () => {
  const ask = async (query = "", options = {}) => download(await request(`/api/audit/export${query}`, options));

  it("memuat semua yang cocok dengan saringannya, dalam waktu WIB, dan aman dari rumus", async () => {
    await write('=HYPERLINK("https://jahat.example","klik")', new Date("2026-06-09T17:00:05Z"));
    const [row] = await owner`select hash from audit_log where tenant_id = ${storeId()} and chain_seq = 2`;
    const response = await ask("?dari=2026-06-10&sampai=2026-06-10");
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="audit-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer())).toBe(
      '\uFEFF"Nomor","Waktu (WIB)","Pelaku","Direstui","Aksi","Tentang","Ringkasan","Kode catatan"\r\n' +
        `"2","2026-06-10 00:00:05","Sistem","","Kabar kurir","","'=HYPERLINK(""https://jahat.example"",""klik"")","${row?.hash}"\r\n`,
    );
  });

  it("menyebut pesanan atau pelanggannya, dan mana yang direstui", async () => {
    const conversation = await answer(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    await decide({ kind: "approve" });
    await workOn(conversation);
    const csv = await (await ask()).text();
    expect(csv).toMatch(/"Restu","ya","Diskon diberikan","KTH-1016","Diskon 20% \(Rp85\.000\) diberikan untuk KTH-1016"/);
    expect(csv).toMatch(/"Pelanggan","","Pesan masuk","Dimas Aryo","Pesan pelanggan masuk"/);
    expect(csv).toMatch(/"Pemilik","","Disetujui",""/);
  });

  it("tidak dibatasi satu halaman, tetapi ada batas atasnya", async () => {
    await inStore(async (tx) => {
      for (let count = 0; count < 40; count += 1) await recordAudit(tx, { tenantId: storeId(), actorType: "customer", action: "message.received", entityType: "conversation", entityId: randomUUID(), summary: "Pesan pelanggan masuk" });
    });
    const rowsOf = (csv: string) => csv.trimEnd().split("\r\n").length - 1;
    expect(rowsOf(await (await ask()).text())).toBe(41);
    const capped = await inStore((tx) => exportAudit(tx, readAuditQuery({}), 5));
    expect(rowsOf(capped)).toBe(5);
    expect(capped).toContain('"41"');
    expect(capped).not.toContain('"36"');
  });

  it("yang tanpa sesi dibawa kembali ke halamannya, yang menjelaskan sebabnya", async () => {
    const response = await ask("", { tenantId: null });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/audit");
  });

  it("gangguan dijawab dengan kalimat, bukan rincian galatnya", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(exportAudit).mockRejectedValueOnce(new Error("gangguan buatan tes"));
    const response = await ask();
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Berkasnya belum bisa dibuat karena ada gangguan. Kembali, lalu coba sekali lagi.");
    expect(log).toHaveBeenCalledOnce();
  });
});
