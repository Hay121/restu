import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Skripnya dijalankan seperti oleh tim, tetapi fetch-nya diganti sebelum baris pertamanya. Jadi tidak ada yang keluar ke internet.
const fakeFetch = `
  const answers = {
    "POST https://api.xendit.co/sessions": { payment_session_id: "ps-1", payment_link_url: "https://dev.xen.to/a" },
    "GET https://api.xendit.co/sessions/ps-1": { status: process.env.UJI_STATUS ?? "ACTIVE" },
    "POST https://api.xendit.co/sessions/ps-1/cancel": { status: "CANCELED" },
    "POST https://api.biteship.com/v1/rates/couriers": { success: true, pricing: [
      { courier_code: "jne", courier_service_code: "yes", price: 30000 },
      { courier_code: "sicepat", courier_service_code: "reg", price: 12000, shipment_duration_range: "1 - 2", shipment_duration_unit: "days" },
    ] },
    "POST https://api.biteship.com/v1/orders": { success: true, id: "kiriman-1", courier: { waybill_id: "WYB-1" } },
    "GET https://api.biteship.com/v1/orders/kiriman-1": { success: true, status: "confirmed", courier: { waybill_id: "WYB-1" } },
    "POST https://api.biteship.com/v1/orders/kiriman-1/cancel": { success: true },
  };
  globalThis.fetch = async (url, { method, body }) => {
    const { courier_company, expires_at } = JSON.parse(body ?? "{}");
    const hours = expires_at && Math.round((new Date(expires_at) - Date.now()) / 3_600_000) + " jam";
    console.log(["KIRIM", method, url, courier_company ?? hours].filter(Boolean).join(" "));
    const isRefused = process.env.UJI_DITOLAK && url.includes(process.env.UJI_DITOLAK);
    return isRefused ? Response.json({ error_code: "INVALID_API_KEY", message: "rahasia" }, { status: 401 }) : Response.json(answers[method + " " + url]);
  };
`;

const BILL = ["POST https://api.xendit.co/sessions 96 jam", "GET https://api.xendit.co/sessions/ps-1", "POST https://api.xendit.co/sessions/ps-1/cancel"];
const RATES = ["POST https://api.biteship.com/v1/rates/couriers"];
const COURIER = ["POST https://api.biteship.com/v1/orders sicepat", "GET https://api.biteship.com/v1/orders/kiriman-1", "POST https://api.biteship.com/v1/orders/kiriman-1/cancel"];
const XENDIT = { XENDIT_SECRET_KEY: "xnd_development_rahasia" };
const BITESHIP = { BITESHIP_API_KEY: "biteship_test.rahasia" };

function tryProviders(variables: Record<string, string>, ...args: string[]) {
  const { APP_URL, DATABASE_URL, SESSION_SECRET, INTERNAL_CRON_SECRET, APPROVAL_HMAC_SECRET, SystemRoot } = process.env;
  const result = spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(fakeFetch)}`, resolve("scripts/try-providers.ts"), ...args], {
    cwd: tmpdir(), // Di sini tidak ada .env.local, jadi kunci asli di komputer ini tidak ikut terbaca.
    env: { APP_URL, DATABASE_URL, SESSION_SECRET, INTERNAL_CRON_SECRET, APPROVAL_HMAC_SECRET, SystemRoot, NODE_ENV: "test", ...variables },
    encoding: "utf8",
  });
  const text = result.stdout + result.stderr;
  expect(text).not.toMatch(/rahasia/);
  return { code: result.status, text, sent: [...text.matchAll(/^KIRIM (.+)$/gm)].map(([, request]) => request) };
}

describe("pnpm providers:try", () => {
  it.each([
    ["Xendit", { ...BITESHIP, XENDIT_SECRET_KEY: "xnd_production_rahasia" }, "XENDIT_SECRET_KEY: harus kunci mode uji"],
    ["Biteship", { ...XENDIT, BITESHIP_API_KEY: "biteship_live.rahasia" }, "BITESHIP_API_KEY: harus kunci mode uji"],
  ])("kunci %s yang asli ditolak sebelum ada yang dikirim", (_name, variables, reason) => {
    const { code, text, sent } = tryProviders(variables, "--pesan-kurir");
    expect({ code, sent }).toEqual({ code: 1, sent: [] });
    expect(text).toContain(reason);
  });

  it("tanpa kunci sama sekali, tidak mengaku berhasil", () => {
    const { code, text, sent } = tryProviders({});
    expect({ code, sent }).toEqual({ code: 1, sent: [] });
    expect(text).toContain("belum diisi");
  });

  it("membuat, membaca, dan menutup satu tagihan, lalu menanyakan ongkir, tanpa memesan kurir", () => {
    const { code, text, sent } = tryProviders({ ...XENDIT, ...BITESHIP });
    expect({ code, sent }).toEqual({ code: 0, sent: [...BILL, ...RATES] });
    expect(text).toContain("sicepat reg Rp12.000 (1-2 hari)");
  });

  it("kurir baru dipesan bila diminta, lalu dibatalkan lagi", () => {
    expect(tryProviders(BITESHIP, "--pesan-kurir")).toMatchObject({ code: 0, sent: [...RATES, ...COURIER] });
  });

  it("argumen yang salah tulis tidak diabaikan", () => {
    const { code, text, sent } = tryProviders(BITESHIP, "--pesan-kurr");
    expect({ code, sent }).toEqual({ code: 1, sent: [] });
    expect(text).toContain("--pesan-kurr tidak dikenal");
  });

  it("satu penyedia yang gagal dilaporkan, dan yang lain tetap dicoba", () => {
    const { code, text, sent } = tryProviders({ ...XENDIT, ...BITESHIP, UJI_DITOLAK: "xendit" });
    expect({ code, sent }).toEqual({ code: 1, sent: [BILL[0], ...RATES] });
    expect(text).toContain("INVALID_API_KEY");
  });

  it("tagihan baru yang mengaku sudah dibayar bukan keberhasilan", () => {
    const { code, text } = tryProviders({ ...XENDIT, UJI_STATUS: "COMPLETED" });
    expect(code).toBe(1);
    expect(text).toMatch(/GAGAL.*paid/);
  });
});
