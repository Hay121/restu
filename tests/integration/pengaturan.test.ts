import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncTelegram } from "@/agent/runtime/telegram";
import { POST as link } from "@/app/api/telegram/link/route";
import { POST as unlink } from "@/app/api/telegram/unlink/route";
import { telegramLinks, tenants } from "@/db/schema";
import { readProfile } from "@/domain/store/profile";
import { readLinkedAccount, readLinkStatus, redeemLinkCode } from "@/domain/telegram/link";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";
import { askForDiscount, askOwner, fakeTelegram, linkAccount, newAccount, refuse, setTelegram } from "./telegram-tiruan";

const store = freshStore();
const { storeId, inStore } = store;
afterEach(() => vi.unstubAllGlobals());

describe("yang dibaca halaman Pengaturan", () => {
  it("profil tokonya", async () => {
    expect(await inStore(readProfile)).toEqual({
      name: "Kopi Tepi Hujan",
      ownerName: "Rina",
      phone: "0812-0000-0100",
      originAddress: "Jl. Contoh No. 1, Bogor Tengah",
      originPostalCode: "16122",
      orderPrefix: "KTH",
    });
  });

  it("akun yang tertaut, tanpa id Telegramnya", async () => {
    expect(await inStore(readLinkStatus)).toBeNull();
    await linkAccount(storeId(), newAccount("Rina Safitri"));
    expect(await inStore(readLinkStatus)).toEqual({ name: "Rina Safitri", linkedAt: expect.any(Date), isFailing: false });
  });

  it("peringatan selama kartu terakhir ditolak Telegram, sampai kartu berikutnya sampai", async () => {
    const telegram = fakeTelegram();
    await linkAccount(storeId());
    telegram.onCall(() => refuse(403, "Forbidden: bot was blocked by the user"));
    await askOwner(store);
    await syncTelegram(storeId());
    expect(await inStore(readLinkStatus)).toMatchObject({ isFailing: true });

    telegram.onCall(() => {});
    await askForDiscount(store);
    await syncTelegram(storeId());
    expect(await inStore(readLinkStatus)).toMatchObject({ isFailing: false });
  });
});

describe("tombol di halaman Pengaturan", () => {
  const site = "http://localhost:3000";
  let cookie = "";
  beforeEach(async () => {
    setTelegram();
    cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
  });
  const press = (route: typeof link, { by = cookie, origin = site } = {}) =>
    route(new NextRequest(`${site}/api/uji`, { method: "POST", headers: { host: "localhost:3000", origin, cookie: by }, body: "{}" }));

  it("Tautkan Telegram: kodenya menautkan akun yang membukanya", async () => {
    const response = await press(link);
    expect(response.status).toBe(200);
    const { code, ...rest } = await response.json();
    expect(rest).toEqual({ bot: "restu_uji_bot", minutes: 10 });
    const rina = newAccount();
    expect(await redeemLinkCode(code, rina)).toMatchObject({ tenantId: storeId() });
    expect(await inStore(readLinkedAccount)).toMatchObject(rina);
  });

  it("Tautkan Telegram ditolak selama botnya belum disiapkan", async () => {
    setTelegram({ FEATURE_TELEGRAM: false });
    const response = await press(link);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Telegram belum disiapkan di sini." });
    expect(await inStore((tx) => tx.$count(telegramLinks))).toBe(0);
  });

  it("Tautkan Telegram ditolak di toko yang dipakai bersama juri", async () => {
    await inStore((tx) => tx.update(tenants).set({ kind: "judge" }).where(eq(tenants.id, storeId())));
    const response = await press(link);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("dipakai bersama semua juri");
  });

  it("Lepas tautan: akunnya tidak lagi tertaut, dan aman ditekan dua kali", async () => {
    await linkAccount(storeId());
    expect([(await press(unlink)).status, (await press(unlink)).status]).toEqual([200, 200]);
    expect(await inStore(readLinkedAccount)).toBeNull();
  });

  it.each([
    ["tanpa sesi", { by: "" }, 401],
    ["dari situs lain", { origin: "https://jahat.example.com" }, 403],
  ])("%s keduanya ditolak", async (_case, sender, status) => {
    await linkAccount(storeId());
    expect([(await press(link, sender)).status, (await press(unlink, sender)).status]).toEqual([status, status]);
    expect(await inStore(readLinkedAccount)).not.toBeNull();
  });
});
