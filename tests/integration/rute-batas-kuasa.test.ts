import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { readMandate } from "@/agent/mandate/view";
import { ownerSettingsOf, parseMandate } from "@/agent/policy/mandate";
import { PUT } from "@/app/api/mandate/route";
import { mandates } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";

const site = "http://localhost:3000";
const { inStore, storeId } = freshStore();
const bundled = ownerSettingsOf(parseMandate(DEFAULT_MANDATE));
const settings = { ...bundled, discount: { auto_max_pct: 5, hard_max_pct: 30 } };
let cookie = "";

beforeEach(async () => {
  cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
});

const put = (body: object, { origin = site, by = cookie } = {}) =>
  PUT(new NextRequest(`${site}/api/mandate`, { method: "PUT", headers: { host: "localhost:3000", origin, cookie: by }, body: JSON.stringify(body) }));
const saved = () => inStore((tx) => readMandate(tx));

it("jawabannya isi halaman yang terbaru", async () => {
  const response = await put({ version: 1, settings });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(await saved());
  expect(await saved()).toMatchObject({ version: 2, settings });
});

describe("yang ditolak", () => {
  it.each([
    ["dari situs lain", 403, { version: 1, settings }, { origin: "https://jahat.example.com" }],
    ["tanpa sesi", 401, { version: 1, settings }, { by: "" }],
    ["versinya sudah tertinggal", 409, { version: 0, settings }, {}],
    ["batas otomatis di atas batas tertinggi", 400, { version: 1, settings: { ...settings, discount: { auto_max_pct: 31, hard_max_pct: 30 } } }, {}],
    ["diskon di atas 100%", 400, { version: 1, settings: { ...settings, discount: { auto_max_pct: 5, hard_max_pct: 101 } } }, {}],
    ["nilai negatif", 400, { version: 1, settings: { ...settings, refund: { auto_max_idr: -1 } } }, {}],
    ["kartu yang langsung kedaluwarsa", 400, { version: 1, settings: { ...settings, approval: { ttl_minutes: 0 } } }, {}],
    ["kartu yang berlaku lebih dari satu jam", 400, { version: 1, settings: { ...settings, approval: { ttl_minutes: 61 } } }, {}],
    ["melarang mengirim pesan", 400, { version: 1, settings: { ...settings, actions: { ...settings.actions, send_customer_message: "deny" } } }, {}],
    // Kalau dianggap "otomatis", isian yang tertinggal diam-diam melonggarkan pilihan yang lama.
    ["satu aksinya tidak disebut", 400, { version: 1, settings: { ...settings, actions: { ...settings.actions, issue_refund: undefined } } }, {}],
    ["sekring yang putus di aksi pertama", 400, { version: 1, settings: { ...settings, breaker: { ...settings.breaker, runs_per_day: 0 } } }, {}],
    ["satu sekringnya tidak disebut", 400, { version: 1, settings: { ...settings, breaker: { ...settings.breaker, refunds_per_day: undefined } } }, {}],
    ["isinya bukan Batas Kuasa", 400, { version: 1 }, {}],
  ])("%s", async (_case, status, body, options) => {
    const response = await put(body, options);
    expect(response.status).toBe(status);
    expect((await response.json()).error).toMatch(/\.$/);
    expect(await saved()).toMatchObject({ version: 1, settings: bundled });
  });
});

it("bagian yang bukan urusan halaman ini diabaikan, tidak ikut tersimpan", async () => {
  await put({ version: 1, settings: { ...settings, stock: { auto_adjust_max_units: 999 }, messaging: { active_window_hours: 999 } } });
  const { settings: stored } = await saved();
  expect(stored).toEqual(settings);
  const [mandate] = await inStore((tx) => tx.select().from(mandates));
  expect(mandate?.settings).toMatchObject({ stock: DEFAULT_MANDATE.stock, messaging: DEFAULT_MANDATE.messaging });
});
