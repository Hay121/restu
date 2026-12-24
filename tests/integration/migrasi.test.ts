import { afterAll, describe, expect, it } from "vitest";
import { connect } from "@/db/connect";
import { migrateDatabase } from "@/db/migrate";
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
});
