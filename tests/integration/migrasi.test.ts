import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asc, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { connect } from "@/db/connect";
import { migrateDatabase } from "@/db/migrate";
import { auditLog } from "@/db/schema";
import { verifyAudit } from "@/domain/audit/verify";
import { cleanUp, owner } from "./helpers";

const ownerUrl = process.env.TEST_DIRECT_DATABASE_URL ?? "";
const appUrl = process.env.TEST_DATABASE_URL ?? "";
const isLocal = ["localhost", "127.0.0.1"].includes(new URL(appUrl).hostname);

afterAll(() => cleanUp());

// Hanya di Postgres komputer sendiri dan CI. Di Supabase, salah kata sandi berulang kali membuat alamat IP kita
// diblokir, dan catatan migrasinya bisa sedang dipakai anggota lain.
describe.runIf(isLocal)("migrasi", () => {
  it("tidak mengganti kata sandi restu_app yang sudah dipakai aplikasi", async () => {
    const otherLaptop = new URL(appUrl);
    otherLaptop.password = "kata-sandi-anggota-lain";
    await expect(migrateDatabase({ ownerUrl, appUrl: otherLaptop.href })).rejects.toThrow("tidak diubah");

    const app = connect(appUrl, 1);
    const [row] = await app`select current_user as name`;
    expect(row).toEqual({ name: "restu_app" });
    await app.end();
  });

  it("berhenti bila ada berkas migrasi yang dilewati", async () => {
    // Berkas pertama jadi tidak tercatat, seperti migrasi lama yang baru saja digabungkan.
    const shiftOldest = (ms: number) => owner`
      update drizzle.__drizzle_migrations set created_at = created_at + ${ms}
      where created_at = (select min(created_at) from drizzle.__drizzle_migrations)`;
    await shiftOldest(-1);
    try {
      await expect(migrateDatabase({ ownerUrl, appUrl })).rejects.toThrow("dilewati");
    } finally {
      await shiftOldest(1);
    }
  });

  it("memberi rantai pada catatan audit yang sudah ada", async () => {
    const name = `restu_uji_${randomUUID().replaceAll("-", "")}`;
    const urlOf = (url: string) => Object.assign(new URL(url), { pathname: `/${name}` }).href;
    await owner.unsafe(`create database ${name}`);
    const oldFolder = migrationsBefore("chain_seq");
    const database = connect(urlOf(ownerUrl), 1);
    const app = connect(urlOf(appUrl), 1);
    try {
      await migrate(drizzle({ client: database }), { migrationsFolder: oldFolder });
      const [first, second] = [randomUUID(), randomUUID()];
      for (const id of [first, second]) {
        await database`
          insert into tenants (id, name, slug, kind, owner_name, origin_postal_code, origin_address, expires_at)
          values (${id}, 'Toko lama', ${id}, 'sandbox', 'Pemilik', '16122', 'Jl. Contoh No. 1', now())`;
      }
      for (const [store, summary] of [[first, "satu"], [second, "tetangga"], [first, "dua"], [first, "tiga"]] as const) {
        await database`
          insert into audit_log (tenant_id, actor_type, action, entity_type, entity_id, summary)
          values (${store}, 'owner', 'uji.catat', 'store', 'toko', ${summary})`;
      }

      await migrateDatabase({ ownerUrl: urlOf(ownerUrl), appUrl: urlOf(appUrl) });

      const readStore = (id: string) =>
        drizzle({ client: app }).transaction(async (tx) => {
          await tx.execute(sql`select set_config('app.tenant_id', ${id}, true)`);
          const chain = await tx.select({ seq: auditLog.chainSeq, summary: auditLog.summary }).from(auditLog).orderBy(asc(auditLog.id));
          return { chain, check: await verifyAudit(tx) };
        });
      expect(await readStore(first)).toMatchObject({
        chain: [{ seq: 1, summary: "satu" }, { seq: 2, summary: "dua" }, { seq: 3, summary: "tiga" }],
        check: { total: 3, problem: null },
      });
      expect(await readStore(second)).toMatchObject({ chain: [{ seq: 1, summary: "tetangga" }], check: { total: 1, problem: null } });
    } finally {
      await Promise.all([database.end(), app.end()]);
      await owner.unsafe(`drop database ${name}`);
      rmSync(oldFolder, { recursive: true });
    }
  });
});

// Salinan folder migrasi yang berhenti tepat sebelum berkas pertama yang memuat kata ini.
function migrationsBefore(word: string) {
  const folder = mkdtempSync(join(tmpdir(), "restu-migrasi-"));
  cpSync("src/db/migrations", folder, { recursive: true });
  const file = join(folder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(file, "utf8")) as { entries: { tag: string }[] };
  const stop = journal.entries.findIndex(({ tag }) => readFileSync(join(folder, `${tag}.sql`), "utf8").includes(word));
  writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.slice(0, stop) }));
  return folder;
}
