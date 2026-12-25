import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { GET } from "@/app/api/files/[id]/route";
import { customers, files, messages } from "@/db/schema";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { MAX_FILE_BYTES } from "@/domain/files/files";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore, readOrderByCode } from "./agent-helpers";

const { storeId, inStore } = freshStore();
const PNG = Buffer.from("89504e470d0a1a0a00ff", "hex"); // Tanda awal berkas PNG, cukup untuk memeriksa isinya tidak berubah.

const sendPicture = (content = PNG) =>
  inStore(async (tx) => {
    const [fajar] = await tx.select().from(customers).where(eq(customers.displayName, "Fajar Nugroho"));
    const picture = { kind: "transfer_proof", name: "bukti-transfer.png", mime: "image/png", content } as const;
    return receiveCustomerMessage(tx, { tenantId: storeId(), customerId: fajar?.id ?? "", text: "udah aku transfer ya kak", picture });
  });
const readMessage = (id: string) => inStore(async (tx) => (await tx.select().from(messages).where(eq(messages.id, id)))[0]);

async function open(url: string, tenantId: string | null = storeId()) {
  const cookie = tenantId ? `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) })}` : "";
  return GET(new NextRequest(`http://localhost:3000${url}`, { headers: { cookie } }), { params: Promise.resolve({ id: url.split("/").at(-1) ?? "" }) });
}

it("gambar tersimpan bersama pesannya, dan pemegang sesi tokonya bisa membukanya", async () => {
  const { conversationId, messageId } = await sendPicture();
  const message = await readMessage(messageId);
  expect(message).toMatchObject({ kind: "image", body: "udah aku transfer ya kak" });
  expect(await inStore((tx) => tx.select({ conversationId: files.conversationId, kind: files.kind }).from(files))).toEqual([{ conversationId, kind: "transfer_proof" }]);

  const response = await open(message?.mediaPath ?? "");
  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "image/png",
    "content-disposition": 'inline; filename="bukti-transfer.png"',
    "cache-control": expect.stringContaining("private"),
  });
  expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG);
});

it("rekap dan CSV stok diunduh sebagai berkas, sedangkan kuitansi tampil di peramban", async () => {
  const { id: orderId } = await inStore((tx) => readOrderByCode(tx, "KTH-1015"));
  const file = { tenantId: storeId(), mime: "text/csv; charset=utf-8", content: Buffer.from("isi") };
  const saved = await inStore((tx) =>
    tx.insert(files).values([
      { ...file, kind: "report", name: "rekap.csv" },
      { ...file, kind: "stock_csv", name: "stok.csv" },
      { ...file, kind: "receipt", name: "kuitansi.pdf", mime: "application/pdf", orderId },
    ]).returning(),
  );
  const shown = await Promise.all(saved.map(async ({ id }) => (await open(`/api/files/${id}`)).headers));
  expect(shown.map((headers) => [headers.get("content-disposition"), headers.get("content-type")])).toEqual([
    ['attachment; filename="rekap.csv"', "text/csv; charset=utf-8"],
    ['attachment; filename="stok.csv"', "text/csv; charset=utf-8"],
    ['inline; filename="kuitansi.pdf"', "application/pdf"],
  ]);
});

it("toko lain, alamat karangan, dan pengunjung tanpa sesi tidak bisa membukanya", async () => {
  const { messageId } = await sendPicture();
  const url = (await readMessage(messageId))?.mediaPath ?? "";
  expect((await open(url, randomUUID())).status).toBe(404);
  expect((await open(url, null)).status).toBe(401);
  expect((await open(`/api/files/${randomUUID()}`)).status).toBe(404);
  expect((await open("/api/files/bukan-uuid")).status).toBe(404);
});

it("basis data menolak pesan gambar tanpa berkas, berkas kosong, dan berkas yang terlalu besar", async () => {
  const { conversationId } = await sendPicture(Buffer.alloc(MAX_FILE_BYTES));
  const save = (message: Partial<typeof messages.$inferInsert>) =>
    inStore((tx) => tx.insert(messages).values({ tenantId: storeId(), conversationId, sender: "customer", body: "halo", ...message }));
  await expect(save({ kind: "image" })).rejects.toThrow();
  await expect(save({ kind: "text", mediaPath: "/api/files/apa-saja" })).rejects.toThrow();
  await expect(sendPicture(Buffer.alloc(0))).rejects.toThrow();
  await expect(sendPicture(Buffer.alloc(MAX_FILE_BYTES + 1))).rejects.toThrow();
});

it("satu pesanan punya paling banyak satu kuitansi, dan hanya kuitansi yang menyebut pesanannya", async () => {
  const save = (file: Partial<typeof files.$inferInsert>) =>
    inStore((tx) => tx.insert(files).values({ tenantId: storeId(), kind: "receipt", name: "kuitansi.pdf", mime: "application/pdf", content: Buffer.from("isi"), ...file }));
  const { id: orderId } = await inStore((tx) => readOrderByCode(tx, "KTH-1015"));
  await save({ orderId });
  await expect(save({ orderId })).rejects.toThrow();
  await expect(save({})).rejects.toThrow();
  await expect(save({ kind: "report", orderId })).rejects.toThrow();
  await expect(save({ orderId: randomUUID() })).rejects.toThrow(); // Pesanan toko lain sama saja dengan yang tidak ada.
  expect(await inStore((tx) => tx.$count(files))).toBe(1);
});
