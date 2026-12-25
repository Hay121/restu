import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { GET as example } from "@/app/api/files/example/route";
import { POST as upload } from "@/app/api/files/route";
import { files, products } from "@/db/schema";
import { takeUploadSlot } from "@/domain/demo/limits";
import { MAX_FILE_BYTES } from "@/domain/files/files";
import { anonymousVisitorId } from "@/lib/http";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";

const { inStore, storeId } = freshStore();
const site = "http://localhost:3000";
let cookie = "", address = "";
beforeEach(async () => {
  address = randomUUID();
  cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
});

const send = (body: string | Buffer, name = "stok.csv", headers: Record<string, string> = {}) =>
  upload(new NextRequest(`${site}/api/files`, { method: "POST", body: new Uint8Array(Buffer.from(body)), headers: { host: "localhost:3000", origin: site, cookie, "x-forwarded-for": address, "x-file-name": encodeURIComponent(name), ...headers } }));
const saved = () => inStore((tx) => tx.select().from(files).where(eq(files.kind, "stock_csv")));
const GOOD = "\uFEFFsku;stok\r\nKTH-GYO-200;13\r\nKTH-HLM-200;24\r\nKTH-LAIN;1";

describe("mengunggah berkas stok", () => {
  it("menyimpannya apa adanya, dan menyebut apa yang akan berubah tanpa mengubahnya", async () => {
    const response = await send(GOOD, "Stok Januari.csv");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "Stok-Januari.csv", changes: 1, skipped: ["Baris 4: SKU-nya tidak ada di katalog."] });
    expect((await saved()).map(({ name, content, runId }) => ({ name, text: content.toString("utf8"), runId }))).toEqual([{ name: "Stok-Januari.csv", text: GOOD, runId: null }]);
    expect(await inStore((tx) => tx.select({ stock: products.stock }).from(products).where(eq(products.sku, "KTH-GYO-200")))).toEqual([{ stock: 3 }]);
  });

  // Kartunya nanti juga tidak memuatnya, jadi pemilik sebaiknya tahu selagi berkasnya masih mudah dibetulkan.
  it("yang kurang dari pesanan pelanggan tidak dihitung, dan disebut sebabnya", async () => {
    const response = await send("sku,stok\nKTH-PTG-200,1\nKTH-GYO-200,13");
    expect(await response.json()).toEqual({ name: "stok.csv", changes: 1, skipped: ["Kopi Arabika Puntang 200 g tidak akan diubah: 2 sudah dipesan pelanggan, sedangkan di berkasmu 1."] });
  });

  it("yang tepat sebanyak pesanan pelanggan masih bisa dipakai", async () => {
    const response = await send("sku,stok\nKTH-PTG-200,2");
    expect(await response.json()).toEqual({ name: "stok.csv", changes: 1, skipped: [] });
  });

  it.each([
    ["dari situs lain", { origin: "https://situs-lain.example" }, 403],
    ["tanpa sesi", { cookie: "" }, 401],
    ["dengan nama yang rusak", { "x-file-name": "%E0%A4%A" }, 400],
  ])("%s ditolak", async (_case, headers, status) => {
    expect((await send(GOOD, "stok.csv", headers)).status).toBe(status);
    expect(await saved()).toEqual([]);
  });

  it("yang bukan CSV ditolak dengan sebabnya", async () => {
    const response = await send(Buffer.from("PK\u0003\u0004\u0000\u0000"), "stok.xlsx");
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/^Berkas ini bukan CSV\. .*simpan sebagai CSV/);
    expect(await saved()).toEqual([]);
  });

  it("paling besar 2 MB, dihitung dari yang benar-benar terkirim", async () => {
    const sheet = `${GOOD}\r\n`;
    const full = sheet + "\n".repeat(MAX_FILE_BYTES - Buffer.byteLength(sheet));
    expect((await send(full)).status).toBe(200);
    const tooBig = await send(`${full}\n`, "besar.csv", { "content-length": "10" });
    expect(tooBig.status).toBe(413);
    expect((await tooBig.json()).error).toContain("2 MB");
    expect(await saved()).toHaveLength(1);
  });

  it("sepuluh berkas sehari, dan yang ditolak tidak ikut dihitung", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); // Jatahnya dihitung menurut jam dinding, jadi jamnya dihentikan.
    onTestFinished(() => void vi.useRealTimers());
    for (let count = 0; count < 3; count++) expect((await send("bukan stok")).status).toBe(409);
    for (let count = 0; count < 10; count++) expect((await send(GOOD)).status).toBe(200);
    const response = await send(GOOD);
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain("10 berkas");
    expect(await saved()).toHaveLength(10);
  });

  // Satu orang bisa membuat beberapa toko, dan ruang basis datanya dipakai bersama.
  it("dari satu alamat juga dibatasi, dan yang ditolak karenanya tidak memotong jatah tokonya", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const visitorId = anonymousVisitorId(new Request(site, { headers: { "x-forwarded-for": address } }));
    for (let count = 0; count < 50; count++) expect(await takeUploadSlot({ tenantId: randomUUID(), visitorId })).toBeNull();
    for (let count = 0; count < 10; count++) {
      const response = await send(GOOD);
      expect(response.status).toBe(429);
      expect((await response.json()).error).toContain("Jaringan internetmu");
    }
    expect(await saved()).toEqual([]);
    address = randomUUID();
    expect((await send(GOOD)).status).toBe(200);
  });
});

describe("berkas contoh", () => {
  const download = (headers: Record<string, string> = { cookie }) => example(new NextRequest(`${site}/api/files/example`, { headers }));

  // Yang tersedia paling sedikit: Tumbler 0, Gayo 3, Set seduh 5.
  it("memuat stok sekarang, dengan tiga barang yang paling sedikit ditambah 10", async () => {
    const response = await download();
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="contoh-stok.csv"',
      "cache-control": "no-store", // Isinya mengikuti stok, tidak seperti berkas yang tersimpan.
    });
    const text = Buffer.from(await response.arrayBuffer()).toString("utf8");
    expect(text).toContain('"sku","nama","stok"');
    for (const [sku, stock] of [["KTH-TMB-350", 10], ["KTH-GYO-200", 13], ["KTH-SDH-SET", 15], ["KTH-HMP-01", 6], ["KTH-HLM-200", 24]]) expect(text).toMatch(new RegExp(`"${sku}","[^"]+","${stock}"`));
    expect(await (await send(text, "contoh-stok.csv")).json()).toEqual({ name: "contoh-stok.csv", changes: 3, skipped: [] });
  });

  it("hanya untuk pemegang sesi tokonya", async () => {
    expect((await download({})).status).toBe(401);
  });
});
