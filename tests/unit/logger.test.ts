import { DrizzleQueryError } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { logError } from "@/lib/logger";

function logged(error: unknown): string {
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  logError("run gagal", { tenantId: "t1", runId: "r1" }, error);
  const line = output.mock.calls.flat().join(" ");
  output.mockRestore();
  return line;
}

it("satu kejadian satu baris JSON yang membawa id toko dan id run", () => {
  const line = logged(new Error("Data percakapan\ntidak lengkap."));
  expect(line).not.toContain("\n");
  expect(JSON.parse(line)).toEqual({ event: "run gagal", tenantId: "t1", runId: "r1", error: "Error: Data percakapan\ntidak lengkap." });
});

// Pesan galat Drizzle memuat semua nilai kueri, termasuk nama dan alamat pelanggan.
it.each([
  ["berkode", Object.assign(new Error("duplicate key"), { code: "23505", constraint_name: "orders_code" }), "Error 23505 orders_code"],
  ["tanpa kode", new RangeError("Invalid time value"), "Error RangeError"],
])("galat basis data dicatat tanpa isi kuerinya: sebab %s", (_case, cause, expected) => {
  const line = logged(new DrizzleQueryError("insert into orders", ["Jl. Contoh No. 7"], cause));
  expect(line).not.toContain("Jl. Contoh");
  expect(JSON.parse(line)).toMatchObject({ error: expected });
});
