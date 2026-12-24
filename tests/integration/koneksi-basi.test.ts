import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { closePool } from "@/db/client";
import { withoutTenant } from "@/db/tenant";

const target = new URL(process.env.TEST_DATABASE_URL ?? "");
const isLocal = ["localhost", "127.0.0.1"].includes(target.hostname);

// Perantara ini meniru jaringan yang memutus koneksi lama tanpa memberi tahu siapa pun.
const sockets: Socket[] = [];
const proxy = createServer((client) => {
  const database = connect(Number(target.port || 5432), target.hostname);
  client.pipe(database).pipe(client);
  for (const socket of [client, database]) {
    socket.on("error", () => {});
    sockets.push(socket);
  }
});
const cutSilently = () => sockets.forEach((socket) => socket.unpipe().pause());
const oneMinuteLater = () => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });

const sleep = (seconds: number) => withoutTenant((tx) => tx.execute(sql`select pg_sleep(${seconds})`));
async function connectionStatus() {
  const [row] = await withoutTenant((tx) => tx.execute(sql`select 'tersambung' as status`));
  return row?.status;
}

// Hanya untuk Postgres lokal atau di CI; koneksi ke Supabase memakai TLS yang tidak bisa lewat perantara ini.
describe.runIf(isLocal)("koneksi yang ikut beku bersama fungsi Vercel", () => {
  beforeAll(async () => {
    await new Promise<void>((ready) => proxy.listen(0, "127.0.0.1", ready));
    const viaProxy = new URL(target);
    viaProxy.hostname = "127.0.0.1";
    viaProxy.port = String((proxy.address() as AddressInfo).port);
    vi.stubEnv("DATABASE_URL", viaProxy.href);
  });
  afterEach(async () => {
    vi.useRealTimers();
    await closePool();
  });
  afterAll(() => {
    sockets.forEach((socket) => socket.destroy());
    proxy.close();
  });

  it("diganti baru, jadi permintaan pertama setelah bangun tidak menggantung", async () => {
    await connectionStatus();
    cutSilently();
    oneMinuteLater();

    expect(await connectionStatus()).toBe("tersambung");
  }, 3_000);

  it("diganti baru walau ada transaksi yang tersangkut di koneksi lama", async () => {
    await Promise.all([sleep(0.05), sleep(0.05), sleep(0.05)]);
    sleep(0.3).catch(() => {}); // Tersangkut selamanya karena koneksinya diputus sebelum dijawab.
    await wait(100);
    cutSilently();
    oneMinuteLater();

    expect(await connectionStatus()).toBe("tersambung");
  }, 3_000);
});
