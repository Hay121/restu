import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approvals, customers, orders, ownerNotes, payments, products, tenants } from "@/db/schema";
import { withoutTenant, withTenant } from "@/db/tenant";
import { cleanUp, createStore, owner, type Store } from "./helpers";

let a: Store;
let b: Store;

beforeAll(async () => {
  a = await createStore("A");
  b = await createStore("B");
});
afterAll(() => cleanUp(a, b));

const productNameOf = (store: Store) =>
  withTenant(store.id, async (tx) => {
    const [product] = await tx.select().from(products).where(eq(products.id, store.productId));
    return product?.name;
  });

describe("toko A terhadap data toko B", () => {
  it("hanya melihat datanya sendiri", async () => {
    const seen = await withTenant(a.id, async (tx) => ({
      tenants: await tx.select({ id: tenants.id }).from(tenants),
      products: await tx.select({ id: products.id }).from(products),
      customers: await tx.select({ id: customers.id }).from(customers),
    }));
    expect(seen).toEqual({
      tenants: [{ id: a.id }],
      products: [{ id: a.productId }],
      customers: [{ id: a.customerId }],
    });
  });

  it("tidak bisa membaca walau tahu id-nya", async () => {
    const rows = await withTenant(a.id, (tx) => tx.select().from(products).where(eq(products.id, b.productId)));
    expect(rows).toEqual([]);
  });

  it("tidak bisa mengubah", async () => {
    const changed = await withTenant(a.id, (tx) =>
      tx.update(products).set({ name: "Dibajak" }).where(eq(products.id, b.productId)).returning(),
    );
    expect(changed).toEqual([]);
    expect(await productNameOf(b)).toBe("Produk B");
  });

  it("tidak bisa menghapus", async () => {
    const deleted = await withTenant(a.id, (tx) => tx.delete(products).where(eq(products.id, b.productId)).returning());
    expect(deleted).toEqual([]);
    expect(await productNameOf(b)).toBe("Produk B");
  });

  it("tidak bisa menyisipkan baris atas nama B", async () => {
    const attempt = withTenant(a.id, (tx) =>
      tx.insert(products).values({
        tenantId: b.id,
        sku: "SUSUPAN",
        name: "Susupan",
        priceIdr: 1,
        costIdr: 1,
        weightGram: 1,
        stock: 1,
      }),
    );
    await expect(attempt).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("tidak bisa memindahkan barisnya sendiri ke B", async () => {
    const attempt = withTenant(a.id, (tx) => tx.update(products).set({ tenantId: b.id }));
    await expect(attempt).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("tidak bisa mengganti id tokonya sendiri", async () => {
    const attempt = withTenant(a.id, (tx) => tx.update(tenants).set({ id: randomUUID() }));
    await expect(attempt).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("tidak bisa membuat pesanan untuk pelanggan B", async () => {
    const attempt = withTenant(a.id, (tx) =>
      tx.insert(orders).values({ tenantId: a.id, code: "X-1", customerId: b.customerId, subtotalIdr: 0, totalIdr: 0 }),
    );
    await expect(attempt).rejects.toMatchObject({ cause: { constraint_name: "orders_customer_fk" } });
  });
});

describe("withTenant", () => {
  it("memberi nol baris bila lupa dipakai, juga pada koneksi bekas toko lain", async () => {
    const usedConnections = new Set<number>();
    let reused = 0;

    for (let round = 0; round < 10; round++) {
      usedConnections.add(await withTenant(a.id, connectionId));
      const { connection, rows } = await withoutTenant(async (tx) => ({
        connection: await connectionId(tx),
        rows: await tx.select().from(products),
      }));
      expect(rows).toEqual([]);
      if (usedConnections.has(connection)) reused++;
    }
    expect(reused).toBeGreaterThan(0);
  });

  it("tidak tertukar saat banyak permintaan berjalan bersamaan", async () => {
    const stores = Array.from({ length: 40 }, (_, index) => (index % 2 === 0 ? a : b));
    const names = await Promise.all(stores.map(productNameOf));
    expect(names).toEqual(stores.map((store) => (store === a ? "Produk A" : "Produk B")));
  });

  it("membatalkan semua perubahan bila fungsinya gagal", async () => {
    const attempt = withTenant(a.id, async (tx) => {
      await tx.update(products).set({ name: "Setengah jadi" });
      throw new Error("gagal di tengah jalan");
    });
    await expect(attempt).rejects.toThrow("gagal di tengah jalan");
    expect(await productNameOf(a)).toBe("Produk A");
  });

  it("menolak id toko yang bukan UUID", async () => {
    await expect(withTenant("bukan-uuid", (tx) => tx.select().from(products))).rejects.toThrow();
  });
});

describe("susunan basis data", () => {
  it("setiap tabel memakai RLS yang juga berlaku bagi pemiliknya", async () => {
    const tables = await owner`
      select c.relname as name, c.relrowsecurity and c.relforcerowsecurity as locked
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')`;
    expect(tables.length).toBeGreaterThanOrEqual(16);
    expect(tables.filter((table) => !table.locked).map((table) => table.name)).toEqual([]);
  });

  it("setiap tabel ber-tenant_id hanya bisa dibuka lewat aturan tenant_isolation", async () => {
    const tables = await owner`
      select c.relname as name,
        (select json_agg(json_build_object(
            'nama', p.polname,
            'untuk', p.polcmd,
            'baca', pg_get_expr(p.polqual, p.polrelid),
            'tulis', pg_get_expr(p.polwithcheck, p.polrelid)))
          from pg_policy p where p.polrelid = c.oid) as policies
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute t on t.attrelid = c.oid and t.attname = 'tenant_id'
      where n.nspname = 'public' and c.relkind in ('r', 'p')`;
    const rule = "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)";
    expect(tables.length).toBeGreaterThanOrEqual(14);
    for (const table of tables) {
      expect(table.policies, table.name).toEqual([{ nama: "tenant_isolation", untuk: "*", baca: rule, tulis: rule }]);
    }
  });

  it("aplikasi tersambung sebagai peran yang tidak bisa menembus RLS", async () => {
    const [role] = await withoutTenant((tx) =>
      tx.execute(sql`
        select rolname as name, rolsuper as super, rolbypassrls as bypass,
          (select count(*)::int from pg_class where relowner = r.oid) as owned,
          (select count(*)::int from pg_auth_members where member = r.oid) as memberships
        from pg_roles r where rolname = current_user`),
    );
    expect(role).toEqual({ name: "restu_app", super: false, bypass: false, owned: 0, memberships: 0 });
  });

  it("fungsi yang berjalan dengan hak pemilik tabel hanya mengembalikan id, atau hanya bisa dijalankan trigger", async () => {
    const functions = await owner`
      select p.proname as name, pg_get_function_result(p.oid) as result, p.proconfig as settings,
        has_function_privilege('restu_app', p.oid, 'execute') as app,
        exists (select from aclexplode(p.proacl) where grantee = 0) as everyone
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'internal' and p.prosecdef order by p.proname`;
    const locked = { settings: "{\"search_path=pg_catalog, pg_temp\"}", everyone: false };
    const returnsIds = { ...locked, result: "TABLE(tenant_id uuid)", app: true };
    expect([...functions]).toEqual([
      { name: "expired_sandboxes", ...returnsIds },
      { name: "link_audit_on_commit", ...locked, result: "trigger", app: false }, // Mengisi rantai audit (ADR 0014).
      { name: "store_of_provider_ref", ...returnsIds },
      { name: "store_of_telegram_code", ...returnsIds },
      { name: "store_of_telegram_message", ...returnsIds },
      { name: "stores_behind_on_telegram", ...returnsIds },
      { name: "unfinished_stores", ...returnsIds },
    ]);
  });

  it.each(["agent_steps", "audit_log", "mandate_versions", "shipping_quotes", "stock_movements"])("%s hanya bisa ditambah", async (table) => {
    for (const statement of [`update ${table} set tenant_id = tenant_id`, `delete from ${table}`]) {
      const attempt = withTenant(a.id, (tx) => tx.execute(sql.raw(statement)));
      await expect(attempt).rejects.toMatchObject({ cause: { message: `permission denied for table ${table}` } });
    }
  });

  it("jadwal tindak lanjut hanya bisa digeser atau dimulai, tidak bisa diganti isinya atau dihapus", async () => {
    const run = (statement: string) => withTenant(a.id, (tx) => tx.execute(sql.raw(statement)));
    for (const statement of [...["note", "topic", "order_id"].map((column) => `update scheduled_jobs set ${column} = ${column}`), "delete from scheduled_jobs"]) {
      await expect(run(statement), statement).rejects.toMatchObject({ cause: { code: "42501" } });
    }
    await run("update scheduled_jobs set run_at = run_at, started_at = started_at");
  });

  it("hasil evaluasi hanya bisa ditambah", async () => {
    for (const statement of ["update eval_results set round = round", "delete from eval_results"]) {
      await expect(withoutTenant((tx) => tx.execute(sql.raw(statement)))).rejects.toMatchObject({ cause: { message: "permission denied for table eval_results" } });
    }
  });

  it("Kartu Restu yang sudah dibuat hanya bisa diisi keputusannya, tidak bisa diganti isinya atau dihapus", async () => {
    const run = (statement: string) => withTenant(a.id, (tx) => tx.execute(sql.raw(statement)));
    for (const column of ["kind", "args", "card", "tool_name", "call_id", "run_id", "rule_id", "pattern_key", "expires_at"]) {
      await expect(run(`update approvals set ${column} = ${column}`)).rejects.toMatchObject({ cause: { code: "42501" } });
    }
    await expect(run("delete from approvals")).rejects.toMatchObject({ cause: { code: "42501" } });
    await run("update approvals set status = status, final_args = final_args, seal = seal, decided_at = decided_at, decided_via = decided_via");
  });

  it("Catatan Pemilik hanya bisa dinonaktifkan, dan hitungan kepercayaan tidak bisa dipindah ke pola lain atau dihapus", async () => {
    const run = (statement: string) => withTenant(a.id, (tx) => tx.execute(sql.raw(statement)));
    const refused = [
      ...["text", "source", "about", "created_by", "created_at"].map((column) => `update owner_notes set ${column} = ${column}`),
      "update trust_stats set pattern_key = pattern_key",
      "delete from owner_notes",
      "delete from trust_stats",
    ];
    for (const statement of refused) await expect(run(statement), statement).rejects.toMatchObject({ cause: { code: "42501" } });
    await run("update owner_notes set is_active = is_active");
    await run("update trust_stats set streak = streak, approved = approved, edited = edited, rejected = rejected, last_rejected_at = last_rejected_at, proposal_open = proposal_open");
  });

  // Kartu tanpa run tidak dikerjakan siapa pun, jadi aksi agen tidak boleh sampai kehilangan run-nya.
  it.each([
    ["aksi agen tanpa run", { kind: "action" as const, runId: null, patternKey: "discount:10-15" }],
    ["usulan yang menempel di sebuah run", { kind: "mandate_change" as const, runId: randomUUID(), patternKey: "discount:10-15" }],
    ["usulan tanpa pola", { kind: "mandate_change" as const, runId: null, patternKey: null }],
  ])("menolak kartu %s", async (_case, change) => {
    const card = { title: "Uji", button: "Uji", risk: "sedang" as const, undo: "", impact: [], evidence: [], quote: null, form: null };
    const attempt = withTenant(a.id, (tx) =>
      tx.insert(approvals).values({ tenantId: a.id, callId: "uji", toolName: "uji", args: {}, ruleId: "UJI", policyReason: "", card, seal: "", expiresAt: new Date(), ...change }),
    );
    await expect(attempt).rejects.toMatchObject({ cause: { constraint_name: "approvals_run_matches" } });
  });

  it.each([["kosong", ""], ["lebih dari 200 huruf", "a".repeat(201)]])("menolak Catatan Pemilik yang %s", async (_case, text) => {
    const attempt = withTenant(a.id, (tx) => tx.insert(ownerNotes).values({ tenantId: a.id, text, source: "written", createdBy: "owner" }));
    await expect(attempt).rejects.toMatchObject({ cause: { constraint_name: "owner_notes_text_valid" } });
  });

  it.each([
    ["alasan penolakan tanpa menyebut aksi yang ditolak", { source: "rejection" as const, about: null }],
    ["catatan biasa yang mengaku alasan penolakan", { source: "written" as const, about: "Beri diskon" }],
  ])("menolak %s", async (_case, change) => {
    const attempt = withTenant(a.id, (tx) => tx.insert(ownerNotes).values({ tenantId: a.id, text: "Stok menipis", createdBy: "owner", ...change }));
    await expect(attempt).rejects.toMatchObject({ cause: { constraint_name: "owner_notes_about_matches" } });
  });

  it("refund dan kabar penyedia yang sudah tercatat hanya bisa diperbarui keadaannya", async () => {
    const run = (statement: string) => withTenant(a.id, (tx) => tx.execute(sql.raw(statement)));
    const refused = [
      ...["amount_idr", "items", "payment_id", "provider_ref", "approval_id"].map((column) => `update refunds set ${column} = ${column}`),
      ...["event_id", "kind", "provider_ref"].map((column) => `update webhook_events set ${column} = ${column}`),
      "delete from refunds",
      "delete from webhook_events",
    ];
    for (const statement of refused) await expect(run(statement), statement).rejects.toMatchObject({ cause: { code: "42501" } });
    await run("update refunds set status = status");
    await run("update webhook_events set attempts = attempts, processed_at = processed_at");
  });

  it.each([
    ["melebihi yang dibayar", { status: "paid" as const, paidAt: new Date(), refundedIdr: 10_001 }],
    ["atas tagihan yang belum dibayar", { refundedIdr: 1 }],
    ["bernilai negatif", { status: "paid" as const, paidAt: new Date(), refundedIdr: -1 }],
  ])("menolak refund %s (INV-03)", async (_case, change) => {
    const attempt = withTenant(a.id, async (tx) => {
      const order = { tenantId: a.id, id: randomUUID(), code: `X-${randomUUID()}`, customerId: a.customerId };
      await tx.insert(orders).values({ ...order, status: "cancelled", subtotalIdr: 10_000, totalIdr: 10_000 });
      const ref = `uji-${randomUUID()}`;
      await tx.insert(payments).values({ tenantId: a.id, orderId: order.id, provider: "mock", providerRef: ref, url: "/", amountIdr: 10_000, ...change });
    });
    await expect(attempt).rejects.toMatchObject({ cause: { constraint_name: "payments_refund_within_paid" } });
  });

  it("menolak stok tersedia yang negatif dan total yang tidak cocok", async () => {
    const oversold = withTenant(a.id, (tx) => tx.update(products).set({ reserved: 6 }));
    await expect(oversold).rejects.toMatchObject({ cause: { constraint_name: "products_stock_available" } });

    const wrongTotal = withTenant(a.id, (tx) =>
      tx.insert(orders).values({
        tenantId: a.id,
        id: randomUUID(),
        code: "X-2",
        customerId: a.customerId,
        subtotalIdr: 10_000,
        totalIdr: 9_000,
      }),
    );
    await expect(wrongTotal).rejects.toMatchObject({ cause: { constraint_name: "orders_total_matches" } });
  });
});

async function connectionId(tx: Parameters<Parameters<typeof withoutTenant>[0]>[0]): Promise<number> {
  const [row] = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  return row?.pid ?? 0;
}
