// Mendaftarkan alamat aplikasi ke Telegram, lalu menampilkan keadaannya. Aman diulang.
//   pnpm telegram:webhook https://contoh.vercel.app
// Isian TELEGRAM_ dibaca dari .env.local, dan harus sama dengan yang dipasang di alamat itu. Tanpa alamat, dipakai APP_URL.
import { existsSync } from "node:fs";
import { ProviderError } from "../src/integrations/errors.ts";
import { readBot, readWebhook, registerWebhook } from "../src/integrations/telegram/client.ts";
import { env, type Env } from "../src/lib/env.ts";
import { formatWib } from "../src/lib/time.ts";

const NEEDED = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_BOT_USERNAME"] as const;
const REFUSALS: Record<number, string> = {
  401: "TELEGRAM_WEBHOOK_SECRET di sana berbeda dengan yang di .env.local.",
  404: "FEATURE_TELEGRAM di sana belum true, atau versi yang terpasang belum mengenal Telegram.",
};

const pass = (text: string) => console.log(`lulus  ${text}`);
function stop(reason: string): never {
  console.error(`GAGAL  ${reason}`);
  process.exit(1);
}

function readConfig(): Env {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  try {
    return env();
  } catch (error) {
    return stop(error instanceof Error ? error.message : "Konfigurasi belum benar.");
  }
}

function webhookAt(address: string): string {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (url?.protocol !== "https:") stop(`${address} tidak bisa dipakai. Telegram hanya mengirim ke alamat https, misalnya: pnpm telegram:webhook https://contoh.vercel.app`);
  return `${url.origin}/api/webhooks/telegram`;
}

// Tanpa ini, webhook yang rahasianya berbeda tampak terdaftar padahal semua kabarnya ditolak. Yang dikirim kabar kosong,
// jadi tidak ada yang dikerjakan. Pengalihan dihitung gagal, karena yang harus didaftarkan alamat akhirnya.
async function checkApp(url: string, secret = "") {
  const response = await fetch(url, { method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: "{}", redirect: "manual" }).catch(() => null);
  if (!response) stop(`${url} tidak menjawab.`);
  if (response.status !== 200) stop(REFUSALS[response.status] ?? `${url} menjawab ${response.status}.`);
}

const config = readConfig();
const missing = NEEDED.filter((name) => !config[name]);
if (missing.length > 0) stop(`${missing.join(" dan ")} belum diisi di .env.local.`);
const url = webhookAt(process.argv[2] ?? config.APP_URL);

try {
  const { username } = await readBot();
  if (username.toLowerCase() !== config.TELEGRAM_BOT_USERNAME?.toLowerCase()) stop(`tokennya milik @${username}, bukan @${config.TELEGRAM_BOT_USERNAME}.`);
  pass(`tokennya milik @${username}`);
  await checkApp(url, config.TELEGRAM_WEBHOOK_SECRET);
  pass("aplikasinya menerima kabar yang membawa rahasia ini");

  await registerWebhook(url);
  const state = await readWebhook();
  if (state.url !== url) stop(`Telegram mencatat alamat lain: ${state.url || "kosong"}.`);
  pass(`webhook terdaftar di ${url}`);
  console.log(`       kabar yang menunggu dikirim: ${state.waiting}`);
  console.log(`       masalah terakhir: ${state.lastProblem ? `${formatWib(state.lastProblem.at)}, ${state.lastProblem.text}` : "belum ada"}`);
} catch (error) {
  if (!(error instanceof ProviderError)) throw error;
  stop(`Telegram menjawab ${error.code}. Kalau 401 atau 404, salin lagi tokennya dari @BotFather.`); // Kodenya saja, tidak pernah tokennya.
}
