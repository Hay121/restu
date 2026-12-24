import { connect } from "../../src/db/connect.ts";
import { findUrlProblem, migrateDatabase } from "../../src/db/migrate.ts";

export default async function setup() {
  const { TEST_DATABASE_URL: appUrl, TEST_DIRECT_DATABASE_URL: ownerUrl } = process.env;
  if (!appUrl || !ownerUrl) {
    throw new Error("TEST_DATABASE_URL dan TEST_DIRECT_DATABASE_URL belum diisi. Lihat .env.example.");
  }
  const problem = findUrlProblem({ ownerUrl, appUrl });
  // Pesannya menyebut variabel milik aplikasi. Yang dipakai tes berawalan TEST_.
  if (problem) throw new Error(problem.replace(/(DIRECT_)?DATABASE_URL/g, "TEST_$&"));

  // Basis data uji dipakai bergantian. Beberapa tes menghitung pemakaian bersama, jadi dua anggota yang menjalankannya
  // bersamaan akan saling menggagalkan. Kuncinya lepas sendiri saat koneksi ini ditutup.
  const owner = connect(ownerUrl, 1);
  try {
    const [lock] = await owner`select pg_try_advisory_lock(hashtext('restu-tes')) as "isFree"`;
    if (!lock?.isFree) {
      console.log("Basis data ujinya sedang dipakai. Menunggu giliran…");
      await owner`select pg_advisory_lock(hashtext('restu-tes'))`;
    }
    await migrateDatabase({ ownerUrl, appUrl });
  } catch (error) {
    await owner.end(); // Tanpa ini Vitest menggantung sesudah gagal.
    throw error;
  }
  return () => owner.end();
}
