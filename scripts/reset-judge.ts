// Mengembalikan toko juri ke isi awalnya, atau membuatnya bila belum ada. Berkas yang disebut di argumen didahulukan,
// misalnya .env.produksi; variabel yang tidak ada di sana diambil dari .env.local.
import { closePool } from "../src/db/client.ts";
import { JUDGE_STORE_ID, openJudgeStore } from "../src/domain/demo/judge.ts";
import { resetDemoStore } from "../src/domain/demo/sandbox.ts";

const [file] = process.argv.slice(2);
if (file) process.loadEnvFile(file);
process.loadEnvFile(".env.local");

if (!(await resetDemoStore(JUDGE_STORE_ID))) await openJudgeStore();
await closePool();
console.log(`Toko juri di ${new URL(process.env.DATABASE_URL ?? "").hostname} kembali ke isi awal.`);
