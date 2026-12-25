import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { asc, eq, sql } from "drizzle-orm";
import type { TransactionSql } from "postgres";
import { afterAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { auditLog, tenants } from "@/db/schema";
import { withTenant, type Tx } from "@/db/tenant";
import { recordAudit } from "@/domain/audit/record";
import { cleanUp, createStore, owner } from "./helpers";

const START = "0".repeat(64); // Pangkal rantai, sebelum ada catatan apa pun.
const REFUSED = "42501";

const stores: { id: string }[] = [];
let storeId: string;
beforeEach(async () => {
  storeId = (await createStore("Rantai")).id;
  stores.push({ id: storeId });
});
afterAll(() => cleanUp(...stores));

const entry = (summary: string) => ({ tenantId: storeId, actorType: "owner" as const, action: "uji.catat", entityType: "store", entityId: "toko", summary });
const write = (...summaries: string[]) =>
  withTenant(storeId, async (tx) => {
    for (const summary of summaries) await recordAudit(tx, entry(summary));
  });
const readChain = (id = storeId) => withTenant(id, (tx) => tx.select().from(auditLog).orderBy(asc(auditLog.chainSeq)));
const readOrder = async () => (await readChain()).map(({ chainSeq, summary }) => [chainSeq, summary]);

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
    const text = `["${storeId}", 1, ${first?.id}, "owner", null, "uji.catat", "store", "KTH-1016", "Diskon \\"10%\\" untuk Kak Ré", {"ok": [true, null], "idr": 8500, "note": "ya"}, 1798164000.123000]`;
    expect(first).toMatchObject({ chainSeq: 1, prevHash: START, hash: createHash("sha256").update(START + text).digest("hex") });
  });

  it("menyambung catatan satu transaksi menurut urutan ditulisnya", async () => {
    await write("satu", "dua", "tiga");
    await write("empat");
    const chain = await readChain();
    expect(await readOrder()).toEqual([[1, "satu"], [2, "dua"], [3, "tiga"], [4, "empat"]]);
    expect(chain.map(({ prevHash }) => prevHash)).toEqual([START, ...chain.slice(0, -1).map(({ hash }) => hash)]);
  });

  it("dimulai dari awal di tiap toko", async () => {
    await write("toko pertama");
    const other = await createStore("Tetangga");
    stores.push(other);
    await withTenant(other.id, (tx) => recordAudit(tx, { ...entry("toko kedua"), tenantId: other.id }));
    expect(await readChain(other.id)).toMatchObject([{ chainSeq: 1, prevHash: START }]);
  });

  it("tidak berlubang karena transaksi yang batal", async () => {
    const cancelled = withTenant(storeId, async (tx) => {
      await recordAudit(tx, entry("tidak jadi"));
      throw new Error("batal");
    });
    await expect(cancelled).rejects.toThrow("batal");
    await write("jadi");
    expect(await readOrder()).toEqual([[1, "jadi"]]);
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
  });

  it("tiga puluh sekaligus tetap menjadi satu rantai", async () => {
    await Promise.all(Array.from({ length: 30 }, (_, index) => write(`${index} awal`, `${index} akhir`)));
    const chain = await readChain();
    expect(chain.map(({ chainSeq }) => chainSeq)).toEqual(Array.from({ length: 60 }, (_, index) => index + 1));
    expect(chain.map(({ prevHash }) => prevHash)).toEqual([START, ...chain.slice(0, -1).map(({ hash }) => hash)]);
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
