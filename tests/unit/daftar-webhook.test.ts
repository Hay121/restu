import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const TELEGRAM = { TELEGRAM_BOT_TOKEN: "110201543:TOKEN-UJI", TELEGRAM_WEBHOOK_SECRET: "SANDI-UJI-untuk-webhook-telegram-1", TELEGRAM_BOT_USERNAME: "restu_uji_bot" };
const SITE = "https://restu.example.com";
const HOOK = `${SITE}/api/webhooks/telegram`;

// Skripnya dijalankan seperti oleh tim, tetapi fetch-nya diganti sebelum baris pertamanya. Jadi tidak ada yang keluar ke internet.
const fakeFetch = `
  const { UJI_APLIKASI = "200", UJI_BOT = "restu_uji_bot", UJI_TERCATAT = "${HOOK}", UJI_DITOLAK, UJI_MASALAH, TELEGRAM_WEBHOOK_SECRET } = process.env;
  globalThis.fetch = async (url, { body, headers, redirect }) => {
    const method = url.split("/").pop();
    const sent = JSON.parse(body ?? "{}");
    if (!url.startsWith("https://api.telegram.org/bot110201543:TOKEN-UJI/")) {
      const hasSecret = headers["x-telegram-bot-api-secret-token"] === TELEGRAM_WEBHOOK_SECRET;
      console.log(["KIRIM", url, hasSecret && "dengan rahasia", "redirect", redirect].filter(Boolean).join(" "));
      return new Response("{}", { status: Number(UJI_APLIKASI) });
    }
    console.log(["KIRIM", method, sent.url, sent.secret_token && (sent.secret_token === TELEGRAM_WEBHOOK_SECRET ? "dengan rahasia" : "RAHASIA LAIN")].filter(Boolean).join(" "));
    if (method === UJI_DITOLAK) return Response.json({ ok: false, error_code: 401, description: "Unauthorized" }, { status: 401 });
    const results = {
      getMe: { id: 1, is_bot: true, first_name: "Restu", username: UJI_BOT },
      setWebhook: true,
      getWebhookInfo: { url: UJI_TERCATAT, has_custom_certificate: false, pending_update_count: 3, ...(UJI_MASALAH && { last_error_date: 1798182120, last_error_message: UJI_MASALAH }) },
    };
    return Response.json({ ok: true, result: results[method] });
  };
`;

function register(address: string | null = SITE, change: Record<string, string> = {}) {
  const { APP_URL, DATABASE_URL, SESSION_SECRET, INTERNAL_CRON_SECRET, APPROVAL_HMAC_SECRET, SystemRoot } = process.env;
  const result = spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(fakeFetch)}`, resolve("scripts/telegram-webhook.ts"), ...(address ? [address] : [])], {
    cwd: tmpdir(), // Di sini tidak ada .env.local, jadi token asli di komputer ini tidak ikut terbaca.
    env: { APP_URL, DATABASE_URL, SESSION_SECRET, INTERNAL_CRON_SECRET, APPROVAL_HMAC_SECRET, SystemRoot, NODE_ENV: "test", ...TELEGRAM, ...change },
    encoding: "utf8",
  });
  const text = result.stdout + result.stderr;
  expect(text).not.toMatch(/TOKEN-UJI|SANDI-UJI/);
  return { code: result.status, text, sent: [...text.matchAll(/^KIRIM (.+)$/gm)].map(([, request]) => request) };
}

const CHECKS = ["getMe", `${HOOK} dengan rahasia redirect manual`];

it("memeriksa botnya dan aplikasinya, mendaftarkan alamatnya, lalu menampilkan keadaannya", () => {
  const { code, text, sent } = register(`${SITE}/`);
  expect({ code, sent }).toEqual({ code: 0, sent: [...CHECKS, `setWebhook ${HOOK} dengan rahasia`, "getWebhookInfo"] });
  expect(text).toContain("@restu_uji_bot");
  expect(text).toContain("menunggu dikirim: 3");
  expect(text).toContain("masalah terakhir: belum ada");
});

it("menyebut masalah terakhir yang dicatat Telegram beserta waktunya", () => {
  expect(register(SITE, { UJI_MASALAH: "Connection timed out" }).text).toContain("masalah terakhir: 25 Des 2026, 14.02 WIB, Connection timed out");
});

it("alamatnya bisa diambil dari APP_URL", () => {
  expect(register(null, { APP_URL: SITE })).toMatchObject({ code: 0, sent: expect.arrayContaining([`setWebhook ${HOOK} dengan rahasia`]) });
});

it.each([
  ["bukan https", "http://localhost:3000"],
  ["salah tulis", "restu"],
])("alamat yang %s ditolak sebelum ada yang dikirim", (_case, address) => {
  const { code, text, sent } = register(address);
  expect({ code, sent }).toEqual({ code: 1, sent: [] });
  expect(text).toContain(`${address} tidak bisa dipakai`);
});

it("isian yang belum lengkap disebut, tanpa mengirim apa pun", () => {
  const { code, text, sent } = register(SITE, { TELEGRAM_BOT_TOKEN: "", TELEGRAM_WEBHOOK_SECRET: "" });
  expect({ code, sent }).toEqual({ code: 1, sent: [] });
  expect(text).toContain("TELEGRAM_BOT_TOKEN dan TELEGRAM_WEBHOOK_SECRET belum diisi");
});

it.each([
  ["tokennya ditolak Telegram", { UJI_DITOLAK: "getMe" }, CHECKS.slice(0, 1), "Telegram menjawab 401"],
  ["tokennya milik bot lain", { UJI_BOT: "bot_lain_bot" }, CHECKS.slice(0, 1), "@bot_lain_bot"],
  ["rahasianya berbeda dengan di aplikasi", { UJI_APLIKASI: "401" }, CHECKS, "TELEGRAM_WEBHOOK_SECRET di sana berbeda"],
  ["fiturnya belum dinyalakan di aplikasi", { UJI_APLIKASI: "404" }, CHECKS, "FEATURE_TELEGRAM"],
  ["alamatnya dialihkan", { UJI_APLIKASI: "308" }, CHECKS, "menjawab 308"],
])("tidak mendaftarkan apa pun bila %s", (_case, change, sent, reason) => {
  const result = register(SITE, change);
  expect({ code: result.code, sent: result.sent }).toEqual({ code: 1, sent });
  expect(result.text).toContain(reason);
});

it("gagal bila yang dicatat Telegram ternyata alamat lain", () => {
  const { code, text } = register(SITE, { UJI_TERCATAT: "https://lama.example.com/api/webhooks/telegram" });
  expect(code).toBe(1);
  expect(text).toContain("alamat lain: https://lama.example.com/api/webhooks/telegram");
});

it("nama botnya tidak membedakan huruf besar", () => {
  expect(register(SITE, { UJI_BOT: "Restu_Uji_Bot" }).code).toBe(0);
});
