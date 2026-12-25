import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { asc, eq, getTableColumns, sql } from "drizzle-orm";
import type { TransactionSql } from "postgres";
import { afterAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { auditLog, tenants } from "@/db/schema";
import { readTenant, withTenant, type Tx } from "@/db/tenant";
import { recordAudit } from "@/domain/audit/record";
import { verifyAudit } from "@/domain/audit/verify";
import { cleanUp, createStore, owner, unguarded } from "./helpers";

const START = "0".repeat(64); // Pangkal rantai, sebelum ada catatan apa pun.
const REFUSED = "42501";

const stores: { id: string }[] = [];
let storeId: string;
beforeEach(async () => {
  storeId = (await createStore("Rantai")).id;
  stores.push({ id: storeId });
});
afterAll(() => cleanUp(...stores));

const entry = (summary: string) => ({ tenantId: storeId, actorType: "owner" as const, action: "agent.paused" as const, entityType: "store", entityId: "toko", summary });
const write = (...summaries: string[]) =>
  withTenant(storeId, async (tx) => {
    for (const summary of summaries) await recordAudit(tx, entry(summary));
  });
const readChain = (id = storeId) => withTenant(id, (tx) => tx.select().from(auditLog).orderBy(asc(auditLog.chainSeq)));
const readOrder = async () => (await readChain()).map(({ chainSeq, summary }) => [chainSeq, summary]);
const verify = (id = storeId) => readTenant(id, verifyAudit);

// Transaksi yang sudah menulis catatannya, tetapi baru disimpan saat finish() dipanggil.
async function openTransaction(work: (tx: Tx) => Promise<unknown>) {
  const written = Promise.withResolvers<void>();
  const mayCommit = Promise.withResolvers<void>();
  onTestFinished(() => mayCommit.resolve());
  const saved = withTenant(storeId, async (tx) => {
    await work(tx);
    written.resolve();
    await mayCommit.promise;
  });
  await Promise.race([written.promise, saved]);
  return {
    finish() {
      mayCommit.resolve();
      return saved;
    },
  };
}

describe("rantainya", () => {
  it("berpangkal pada angka nol, dan kodenya bisa dihitung ulang tanpa basis data", async () => {
    await withTenant(storeId, (tx) =>
      recordAudit(tx, {
        ...entry('Diskon "10%" untuk Kak Ré'),
        entityId: "KTH-1016",
        data: { note: "ya", idr: 8500, ok: [true, null] },
        createdAt: new Date("2026-12-25T02:00:00.123Z"),
      }),
    );
    const [first] = await readChain();
    const text = `["${storeId}", 1, ${first?.id}, "owner", null, "agent.paused", "store", "KTH-1016", "Diskon \\"10%\\" untuk Kak Ré", {"ok": [true, null], "idr": 8500, "note": "ya"}, 1798164000.123000]`;
    expect(first).toMatchObject({ chainSeq: 1, prevHash: START, hash: createHash("sha256").update(START + text).digest("hex") });
  });

  it("menyambung catatan satu transaksi menurut urutan ditulisnya", async () => {
    await write("satu", "dua", "tiga");
    await write("empat");
    const chain = await readChain();
    expect(await readOrder()).toEqual([[1, "satu"], [2, "dua"], [3, "tiga"], [4, "empat"]]);
    expect(chain.map(({ prevHash }) => prevHash)).toEqual([START, ...chain.slice(0, -1).map(({ hash }) => hash)]);
    expect(await verify()).toMatchObject({ total: 4, problem: null });
  });

  it("dimulai dari awal di tiap toko", async () => {
    await write("toko pertama");
    const other = await createStore("Tetangga");
    stores.push(other);
    await withTenant(other.id, (tx) => recordAudit(tx, { ...entry("toko kedua"), tenantId: other.id }));
    expect(await readChain(other.id)).toMatchObject([{ chainSeq: 1, prevHash: START }]);
    expect(await verify(other.id)).toMatchObject({ total: 1, problem: null });
  });

  it("tidak berlubang karena transaksi yang batal", async () => {
    const cancelled = withTenant(storeId, async (tx) => {
      await recordAudit(tx, entry("tidak jadi"));
      throw new Error("batal");
    });
    await expect(cancelled).rejects.toThrow("batal");
    await write("jadi");
    expect(await readOrder()).toEqual([[1, "jadi"]]);
    expect(await verify()).toMatchObject({ total: 1, problem: null });
  });
});

describe("transaksi yang tumpang tindih", () => {
  it("yang belum selesai tidak menahan yang lain, dan disambung di belakangnya walau idnya lebih kecil", async () => {
    const slow = await openTransaction((tx) => recordAudit(tx, entry("ditulis dulu")));
    const outcome = await Promise.race([write("disimpan dulu").then(() => "tersimpan"), wait(5_000).then(() => "masih menunggu")]);
    expect(outcome).toBe("tersimpan");
    await slow.finish();
    await write("sesudahnya");

    const [first, second] = await readChain();
    expect(await readOrder()).toEqual([[1, "disimpan dulu"], [2, "ditulis dulu"], [3, "sesudahnya"]]);
    expect(second?.id).toBeLessThan(first?.id ?? 0);
    expect(await verify()).toMatchObject({ total: 3, problem: null });
  });

  it("yang selesai pada saat yang sama bergiliran, tidak bercabang, dan toko lain tidak ikut menunggu", async () => {
    const neighbour = await createStore("Tetangga");
    stores.push(neighbour);
    // Yang pertama sudah menyambung catatannya, tetapi belum tersimpan, jadi yang kedua belum bisa melihatnya.
    const first = await openTransaction(async (tx) => {
      await recordAudit(tx, entry("pertama"));
      await tx.execute(sql`set constraints all immediate`);
    });
    let isSaved = false;
    const second = write("kedua").then(() => void (isSaved = true));
    const next = withTenant(neighbour.id, (tx) => recordAudit(tx, { ...entry("toko lain"), tenantId: neighbour.id })).then(() => "tersimpan");
    expect(await Promise.race([next, wait(5_000).then(() => "masih menunggu")])).toBe("tersimpan");
    await wait(300);
    expect(isSaved).toBe(false);
    await first.finish();
    await second;
    expect(await readOrder()).toEqual([[1, "pertama"], [2, "kedua"]]);
    expect(await verify()).toMatchObject({ total: 2, problem: null });
  });

  it("tiga puluh sekaligus tetap menjadi satu rantai", async () => {
    await Promise.all(Array.from({ length: 30 }, (_, index) => write(`${index} awal`, `${index} akhir`)));
    const chain = await readChain();
    expect(chain.map(({ chainSeq }) => chainSeq)).toEqual(Array.from({ length: 60 }, (_, index) => index + 1));
    expect(chain.map(({ prevHash }) => prevHash)).toEqual([START, ...chain.slice(0, -1).map(({ hash }) => hash)]);
    expect(await verify()).toMatchObject({ total: 60, problem: null });
  });

  // Semua transaksi aplikasi membaca keadaan terbaru. Kalau suatu hari ada yang tidak, transaksinya gagal.
  it("yang masih melihat keadaan lama ditolak, bukan membuat cabang", async () => {
    const stale = owner.begin("isolation level repeatable read", async (tx) => {
      await tx`select 1 from tenants limit 1`;
      await write("lebih dulu");
      await insertAs(tx, "terlambat");
    });
    await expect(stale).rejects.toMatchObject({ constraint_name: "audit_log_chain" });
    expect(await readOrder()).toEqual([[1, "lebih dulu"]]);
  });
});

describe("catatan yang sudah ditulis", () => {
  it.each([
    ["diubah", (tx: TransactionSql) => tx`update audit_log set summary = 'diganti' where tenant_id = ${storeId}`],
    ["diganti kodenya", (tx: TransactionSql) => tx`update audit_log set hash = ${START} where tenant_id = ${storeId}`],
    ["dihapus", (tx: TransactionSql) => tx`delete from audit_log where tenant_id = ${storeId}`],
    ["dikosongkan bersama tabelnya", (tx: TransactionSql) => tx`truncate audit_log`],
  ])("tidak bisa %s, juga oleh pemilik tabelnya", async (_case, change) => {
    await write("asli");
    const attempt = owner.begin(async (tx) => {
      await change(tx);
      throw new Error("seharusnya sudah ditolak"); // Tabelnya dipakai tes lain juga, jadi tidak pernah benar-benar dikosongkan.
    });
    await expect(attempt).rejects.toMatchObject({ code: REFUSED });
    expect(await readOrder()).toEqual([[1, "asli"]]);
  });

  it("tidak bisa diubah juga di transaksi yang menulisnya", async () => {
    const attempt = owner.begin(async (tx) => {
      await insertAs(tx, "asli");
      await tx`update audit_log set summary = 'diganti' where tenant_id = ${storeId}`;
    });
    await expect(attempt).rejects.toMatchObject({ code: REFUSED });
  });

  it("tidak bisa membawa kodenya sendiri", async () => {
    const forged = { chainSeq: 1, prevHash: START, hash: "a".repeat(64) };
    await expect(withTenant(storeId, (tx) => tx.insert(auditLog).values({ ...entry("palsu"), ...forged }))).rejects.toMatchObject({ code: REFUSED });
    const filled = owner.begin(async (tx) => {
      await insertAs(tx, "palsu");
      await tx`update audit_log set chain_seq = 1, prev_hash = ${START}, hash = ${forged.hash} where tenant_id = ${storeId}`;
    });
    await expect(filled).rejects.toMatchObject({ code: REFUSED });
    expect(await readOrder()).toEqual([]);
  });
});

describe("verifikasi", () => {
  // Satu cara merusak untuk tiap kolom, di catatan kedua dari tiga.
  const changes: Record<string, [change: string, problem: string]> = {
    id: ["id = default", "changed"],
    actor_type: ["actor_type = 'agent'", "changed"],
    actor_id: ["actor_id = 'orang-lain'", "changed"],
    action: ["action = 'uji.lain'", "changed"],
    entity_type: ["entity_type = 'order'", "changed"],
    entity_id: ["entity_id = 'pesanan-lain'", "changed"],
    summary: ["summary = 'ditulis ulang'", "changed"],
    data: [`data = '{"idr": 1}'`, "changed"],
    created_at: ["created_at = created_at + interval '1 microsecond'", "changed"],
    chain_seq: ["chain_seq = 9", "missing"],
    prev_hash: ["prev_hash = hash", "unlinked"],
    hash: ["hash = prev_hash", "changed"],
  };

  it.each(Object.entries(changes))("menemukan %s yang diubah", async (_column, [change, kind]) => {
    await write("satu", "dua", "tiga");
    await unguarded((tx) => tx.unsafe(`update audit_log set ${change} where tenant_id = $1 and chain_seq = 2`, [storeId]));
    expect(await verify()).toMatchObject({ total: 3, problem: { kind, seq: 2 } });
  });

  it("memeriksa semua kolom, jadi kolom baru tidak bisa lupa ikut dihitung", () => {
    const columns = Object.values(getTableColumns(auditLog)).map(({ name }) => name);
    expect(Object.keys(changes).sort()).toEqual(columns.filter((name) => name !== "tenant_id").sort());
  });

  it("membedakan isi kolom yang digeser ke kolom sebelahnya", async () => {
    await write("satu");
    await unguarded((tx) => tx`update audit_log set entity_type = 'storet', entity_id = 'oko' where tenant_id = ${storeId}`);
    expect(await verify()).toMatchObject({ problem: { kind: "changed", seq: 1 } });
  });

  it("menemukan catatan yang dipindahkan ke toko lain", async () => {
    await write("satu", "dua");
    const other = await createStore("Tujuan");
    stores.push(other);
    await unguarded((tx) => tx`update audit_log set tenant_id = ${other.id} where tenant_id = ${storeId} and chain_seq = 1`);
    expect(await verify()).toMatchObject({ total: 1, problem: { kind: "missing", seq: 1 } });
    expect(await verify(other.id)).toMatchObject({ total: 1, problem: { kind: "changed", seq: 1 } });
  });

  it.each([1, 2])("menemukan catatan ke-%i yang dihapus", async (seq) => {
    await write("satu", "dua", "tiga");
    await unguarded((tx) => tx`delete from audit_log where tenant_id = ${storeId} and chain_seq = ${seq}`);
    expect(await verify()).toMatchObject({ total: 2, problem: { kind: "missing", seq } });
  });

  it("menemukan catatan yang kodenya ikut dihitung ulang, lewat catatan sesudahnya", async () => {
    await write("satu", "dua", "tiga");
    await unguarded(async (tx) => {
      await tx`update audit_log set summary = 'ditulis ulang' where tenant_id = ${storeId} and chain_seq = 2`;
      await tx`update audit_log set hash = internal.audit_hash(audit_log) where tenant_id = ${storeId} and chain_seq = 2`;
    });
    expect(await verify()).toMatchObject({ problem: { kind: "unlinked", seq: 3, summary: "tiga" } });
  });

  it("menemukan catatan yang diselipkan tanpa rantai", async () => {
    await write("satu");
    await unguarded((tx) => insertAs(tx, "selipan"));
    expect(await verify()).toMatchObject({ total: 2, problem: { kind: "unchained", seq: 2, summary: "selipan" } });
  });

  it("menyebut yang rusak paling awal, dan hanya di toko yang diperiksa", async () => {
    const neighbour = await createStore("Tetangga");
    stores.push(neighbour);
    await withTenant(neighbour.id, (tx) => recordAudit(tx, { ...entry("tetangga"), tenantId: neighbour.id }));
    await write("satu", "dua", "tiga", "empat");
    await unguarded((tx) => tx`update audit_log set summary = 'ditulis ulang' where tenant_id = ${storeId} and chain_seq in (2, 4)`);
    expect(await verify()).toMatchObject({ total: 4, problem: { kind: "changed", seq: 2, summary: "ditulis ulang" } });
    expect(await verify(neighbour.id)).toMatchObject({ total: 1, problem: null });
  });

  it("menyebut sejak kapan catatannya ada, dan jujur bila belum ada", async () => {
    expect(await verify()).toEqual({ total: 0, since: null, lastHash: null, problem: null });
    await withTenant(storeId, (tx) => recordAudit(tx, { ...entry("lama"), createdAt: new Date("2026-12-24T02:12:00Z") }));
    await write("baru");
    const last = (await readChain()).at(-1);
    expect(await verify()).toEqual({ total: 2, since: new Date("2026-12-24T02:12:00Z"), lastHash: last?.hash, problem: null });
  });
});

describe("toko yang dihapus", () => {
  const remove = (tx: Tx) => tx.delete(tenants).where(eq(tenants.id, storeId));
  const create = (tx: Tx, kind: "sandbox" | "real" = "sandbox") =>
    tx.insert(tenants).values({
      id: storeId, name: "Toko", slug: `uji-${storeId}`, kind, ownerName: "Pemilik", originPostalCode: "16122", originAddress: "Jl. Contoh No. 1", expiresAt: new Date(Date.now() + 3_600_000),
    });

  it("membawa seluruh catatannya", async () => {
    await write("satu", "dua");
    await withTenant(storeId, remove);
    expect(await owner`select id from audit_log where tenant_id = ${storeId}`).toHaveLength(0);
  });

  it("lalu diisi ulang dalam satu transaksi memulai rantainya dari awal", async () => {
    await write("satu", "dua");
    await withTenant(storeId, async (tx) => {
      await recordAudit(tx, entry("menjelang reset"));
      await remove(tx);
      await create(tx);
      await recordAudit(tx, entry("toko baru"));
    });
    expect(await readChain()).toMatchObject([{ chainSeq: 1, prevHash: START, summary: "toko baru" }]);
    expect(await verify()).toMatchObject({ total: 1, problem: null });
  });

  // Catatan toko demo memang harus bisa hilang bersama tokonya. Milik toko sungguhan tidak.
  it("ditolak bila tokonya sungguhan", async () => {
    const attempt = withTenant(storeId, async (tx) => {
      await remove(tx);
      await create(tx, "real");
      await remove(tx);
    });
    await expect(attempt).rejects.toMatchObject({ cause: { code: REFUSED } });
  });
});

// Menulis langsung sebagai pemilik tabel, tanpa lewat aplikasi.
const insertAs = (tx: TransactionSql, summary: string) =>
  tx`insert into audit_log (tenant_id, actor_type, action, entity_type, entity_id, summary) values (${storeId}, 'owner', 'uji.catat', 'store', 'toko', ${summary})`;

