import { asc, eq, like } from "drizzle-orm";
import { expect, it } from "vitest";
import { auditLog, telegramCards, telegramLinks, tenants } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { createSandbox, resetDemoStore } from "@/domain/demo/sandbox";
import { createLinkCode, findStoreOfMessage, readLinkedAccount, redeemLinkCode, unlinkAccount } from "@/domain/telegram/link";
import { addMinutes } from "@/lib/time";
import { call, freshStore, script, work } from "./agent-helpers";
import { owner } from "./helpers";

const store = freshStore();

// Id Telegram acak, jadi tes yang berjalan bersamaan tidak berebut akun. Lebih besar dari 32 bit, seperti akun baru sekarang.
const newId = () => 5_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
const accountOf = (name: string, id = newId()) => ({ chatId: id, userId: id, name });
const linkedTo = (tenantId = store.storeId()) => withTenant(tenantId, readLinkedAccount);
const createCode = async (now?: Date) => (await createLinkCode(store.storeId(), now)).code;
const readEvents = () =>
  store.inStore((tx) =>
    tx
      .select({ actorType: auditLog.actorType, action: auditLog.action, summary: auditLog.summary })
      .from(auditLog)
      .where(like(auditLog.action, "telegram.%"))
      .orderBy(asc(auditLog.createdAt)),
  );

it("kode dari toko menautkan akun yang membukanya, dan tercatat di audit", async () => {
  const rina = accountOf("Rina Safitri");
  expect(await linkedTo()).toBeNull();
  const code = await createCode();
  expect(await linkedTo()).toBeNull(); // Kode saja belum menautkan apa pun.

  const [{ name = "" } = {}] = await store.inStore((tx) => tx.select({ name: tenants.name }).from(tenants));
  expect(await redeemLinkCode(code, rina)).toEqual({ tenantId: store.storeId(), storeName: name });
  expect(await linkedTo()).toMatchObject({ ...rina, linkedAt: expect.any(Date) });
  expect(await readEvents()).toEqual([
    { actorType: "owner", action: "telegram.code_created", summary: "Kode tautan Telegram dibuat" },
    { actorType: "owner", action: "telegram.linked", summary: "Akun Telegram Rina Safitri ditautkan" },
  ]);
});

it("kodenya sendiri tidak disimpan", async () => {
  const code = await createCode();
  expect(code).toMatch(/^[\w-]{22}$/); // 128 bit acak. Batas Telegram 64 huruf.
  const [row] = await store.inStore((tx) => tx.select().from(telegramLinks));
  expect(row?.codeHash).toMatch(/^[\w-]{43}$/);
  expect(JSON.stringify(row)).not.toContain(code);
});

it("satu kode hanya untuk satu akun, juga bila dibuka bersamaan", async () => {
  const code = await createCode();
  const accounts = [accountOf("Rina"), accountOf("Bayu"), accountOf("Citra")];
  const results = await Promise.all(accounts.map((account) => redeemLinkCode(code, account)));
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await linkedTo()).toMatchObject(accounts[results.findIndex(Boolean)] ?? {});
  expect(await redeemLinkCode(code, accountOf("Dewi"))).toBeNull();
});

it.each([
  ["sesaat sebelum 10 menit", new Date("2026-12-25T03:09:59Z"), true],
  ["tepat 10 menit", new Date("2026-12-25T03:10:00Z"), false],
])("kode yang dibuka %s", async (_case, openedAt, isValid) => {
  const code = await createCode(new Date("2026-12-25T03:00:00Z"));
  expect((await redeemLinkCode(code, accountOf("Rina"), openedAt)) !== null).toBe(isValid);
  expect((await linkedTo()) !== null).toBe(isValid);
});

it("kode baru membatalkan yang lama, dan kode karangan tidak menautkan siapa pun", async () => {
  const old = await createCode();
  const fresh = await createCode();
  for (const code of [old, "", "kode-karangan", `${fresh}x`]) expect(await redeemLinkCode(code, accountOf("Rina"))).toBeNull();
  expect(await linkedTo()).toBeNull();
  expect(await redeemLinkCode(fresh, accountOf("Rina"))).not.toBeNull();
});

// Kartu yang pernah dikirim ke satu akun, untuk melihat apakah akun itu masih bisa memakainya.
async function sendCardTo(chatId: number) {
  await work(await store.startRun("Bisa jadi kado?"), script({ calls: [call("ask_owner", { question: "Boleh dibungkus kado?" })] }));
  const [approval] = await store.readApprovals();
  await store.inStore((tx) => tx.insert(telegramCards).values({ tenantId: store.storeId(), approvalId: approval?.id ?? "", chatId, messageId: 71, messagesSeen: 0, state: "open" }));
}

it("menautkan ulang menggantikan akun lama beserta semua kartunya", async () => {
  const [rina, bayu] = [accountOf("Rina"), accountOf("Bayu")];
  await redeemLinkCode(await createCode(), rina);
  await sendCardTo(rina.chatId);
  expect(await findStoreOfMessage({ chatId: rina.chatId, messageId: 71 })).toBe(store.storeId());

  const code = await createCode();
  expect(await linkedTo()).toMatchObject(rina); // Kode yang belum dibuka tidak memutus yang sudah tertaut.
  await redeemLinkCode(code, bayu);
  expect(await linkedTo()).toMatchObject(bayu);
  expect(await findStoreOfMessage({ chatId: rina.chatId, messageId: 71 })).toBeNull();
  expect(await store.inStore((tx) => tx.$count(telegramCards))).toBe(0);
});

it("satu akun boleh memegang beberapa toko, dan tiap pesan menunjuk tokonya sendiri", async () => {
  const rina = accountOf("Rina");
  const other = await createSandbox();
  await redeemLinkCode(await createCode(), rina);
  await redeemLinkCode((await createLinkCode(other.tenantId)).code, rina);
  expect([await linkedTo(), await linkedTo(other.tenantId)]).toEqual([expect.objectContaining(rina), expect.objectContaining(rina)]);
  await sendCardTo(rina.chatId);
  expect(await findStoreOfMessage({ chatId: rina.chatId, messageId: 71 })).toBe(store.storeId());
  expect(await findStoreOfMessage({ chatId: rina.chatId, messageId: 72 })).toBeNull();
  expect(await findStoreOfMessage({ chatId: rina.chatId + 1, messageId: 71 })).toBeNull();
  await owner`delete from tenants where id = ${other.tenantId}`;
});

it("melepas tautan juga membatalkan kode yang belum dibuka, dan aman diulang", async () => {
  await redeemLinkCode(await createCode(), accountOf("Rina Safitri"));
  const code = await createCode();
  await unlinkAccount(store.storeId());
  await unlinkAccount(store.storeId());
  expect(await linkedTo()).toBeNull();
  expect(await redeemLinkCode(code, accountOf("Bayu"))).toBeNull();
  expect((await readEvents()).slice(-1)).toEqual([{ actorType: "owner", action: "telegram.unlinked", summary: "Akun Telegram Rina Safitri dilepas" }]);
  expect(await readEvents()).toHaveLength(4);
});

it("toko juri yang dipakai bersama tidak bisa ditautkan", async () => {
  await store.inStore((tx) => tx.update(tenants).set({ kind: "judge" }).where(eq(tenants.id, store.storeId())));
  await expect(createCode()).rejects.toMatchObject({ code: "SHARED_STORE" });
  expect(await store.inStore((tx) => tx.$count(telegramLinks))).toBe(0);
});

it("mengembalikan toko demo ke awal melepas tautannya", async () => {
  await redeemLinkCode(await createCode(), accountOf("Rina"));
  await sendCardTo((await linkedTo())?.chatId ?? 0);
  expect(await resetDemoStore(store.storeId())).toBe(true);
  expect(await linkedTo()).toBeNull();
});

it("akun yang tertaut tidak bisa diganti di tempat, hanya dilepas lalu ditautkan lagi", async () => {
  await redeemLinkCode(await createCode(), accountOf("Rina"), addMinutes(new Date(), 1));
  for (const change of [{ chatId: 1 }, { userId: 1 }, { displayName: "Bayu" }]) {
    await expect(store.inStore((tx) => tx.update(telegramLinks).set(change))).rejects.toMatchObject({ cause: { code: "42501" } });
  }
  await expect(store.inStore((tx) => tx.update(telegramCards).set({ chatId: 1 }))).rejects.toMatchObject({ cause: { code: "42501" } });
  await expect(store.inStore((tx) => tx.delete(telegramCards))).rejects.toMatchObject({ cause: { code: "42501" } });
});
