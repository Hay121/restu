import { expect, it } from "vitest";
import { z } from "zod";
import { describeCall, findTool, TOOLS, toolSpecs } from "@/agent/tools/registry";

const specs = (["customer", "event", "mission"] as const).flatMap(toolSpecs).filter(({ name }, index, all) => all.findIndex((other) => other.name === name) === index);

// Semua nama kolom di dalam satu skema, termasuk yang bertingkat.
function fieldsOf(schema: unknown): string[] {
  if (typeof schema !== "object" || schema === null) return [];
  const { properties = {} } = schema as { properties?: object };
  return [...Object.keys(properties), ...Object.values(schema).flatMap(fieldsOf)];
}

it("rencana menghitung langkah yang dilewati atau gagal sebagai langkah yang sudah dilalui", () => {
  const plan = (...statuses: string[]) => describeCall("update_plan", { reason: "uji", steps: statuses.map((status, index) => ({ title: `Langkah ${index}`, status })) }, null);
  expect(plan("pending", "pending")).toBe("Menyusun rencana 2 langkah");
  expect(plan("in_progress", "pending")).toBe("Menyusun rencana 2 langkah");
  expect(plan("done", "skipped", "failed", "in_progress")).toBe("Rencana: 3 dari 4 langkah selesai");
});

// Gemini pernah menawar turun sendiri ke batas otomatisnya, atau bertanya bebas. Pemiliknya jadi tidak tahu apa yang diminta.
it("diskon yang diminta pelanggan diajukan apa adanya, walau di atas batas otomatis", () => {
  const { description = "" } = specs.find(({ name }) => name === "apply_discount") ?? {};
  expect(description).toContain("persis seperti yang diminta, juga bila di atas batas otomatis");
  expect(description).toContain("Jangan menurunkannya sendiri");
});

it("pencarian pesanan diceritakan dengan kalimat, bukan nama status", () => {
  const search = (args: object, output: object | null = null) => describeCall("query_orders", { reason: "uji", ...args }, output);
  expect(search({ status: ["awaiting_payment"], older_than_hours: 24 }, { matched: 3 })).toBe("Mencari pesanan yang belum dibayar lebih dari 24 jam: 3 ditemukan");
  expect(search({ status: ["paid", "processing"], customer_name: "Ratna" })).toBe("Mencari pesanan yang lunas atau disiapkan atas nama Ratna");
  expect(search({})).toBe("Mencari pesanan");
});

// Risikonya menentukan mana yang boleh otomatis di tingkat Pantau dan Dampingi, jadi mengubahnya harus disengaja.
it("daftar tool dan risikonya persis seperti yang disetujui: tidak ada yang mengubah kuasa atau memutuskan restu (INV-09)", () => {
  expect(Object.fromEntries(TOOLS.map(({ name, risk }) => [name, risk]))).toEqual({
    update_plan: "meta",
    search_products: "read",
    get_customer_context: "read",
    check_shipping_rates: "read",
    check_payment_status: "read",
    read_transfer_proof: "read",
    track_shipment: "read",
    schedule_followup: "meta",
    upsert_draft_order: "write_internal",
    apply_discount: "write_internal",
    create_payment_link: "money_in",
    book_courier: "money_out",
    issue_refund: "money_out",
    cancel_order: "write_internal",
    confirm_payment_manually: "money_in",
    query_orders: "read",
    get_sales_summary: "read",
    create_document: "write_internal",
    read_uploaded_file: "read",
    adjust_stock: "sensitive_data",
    send_bulk_messages: "external_comm",
    send_customer_message: "external_comm",
    ask_owner: "write_internal",
    handover_to_human: "external_comm",
  });
});

// Tabel di PRD §5.4. C: chat pelanggan, E: peristiwa, M: misi pemilik.
it("tiap tool hanya tersedia di jenis run yang disetujui", () => {
  const scopes = { C: "customer", E: "event", M: "mission" } as const;
  const available = (tool: string) => Object.entries(scopes).flatMap(([initial, scope]) => (toolSpecs(scope).some(({ name }) => name === tool) ? [initial] : []));
  expect(Object.fromEntries(TOOLS.map(({ name }) => [name, available(name).join(" ")]))).toEqual({
    update_plan: "C E M",
    search_products: "C M",
    get_customer_context: "C E",
    check_shipping_rates: "C M",
    check_payment_status: "C E M",
    read_transfer_proof: "C",
    track_shipment: "C E M",
    schedule_followup: "C E M",
    upsert_draft_order: "C",
    apply_discount: "C",
    create_payment_link: "C",
    book_courier: "E",
    issue_refund: "C E M",
    cancel_order: "C M",
    confirm_payment_manually: "C M",
    query_orders: "M",
    get_sales_summary: "M",
    create_document: "E M",
    read_uploaded_file: "M",
    adjust_stock: "M",
    send_bulk_messages: "M",
    send_customer_message: "C E",
    ask_owner: "C E M",
    handover_to_human: "C",
  });
});

it.each(specs.map((spec) => [spec.name, spec] as const))("%s tidak menerima uang dari model (INV-01)", (_name, spec) => {
  expect(fieldsOf(spec.inputSchema).filter((field) => /_idr$|price|discount|pct|weight/.test(field))).toEqual([]);
});

// Misi memang boleh menyentuh semua pelanggan. Run lain tidak: siapa pelanggannya ditentukan server.
it.each([...toolSpecs("customer"), ...toolSpecs("event")].map((spec) => [spec.name, spec] as const))("%s tidak bisa memilih pelanggannya sendiri (INV-06)", (_name, spec) => {
  expect(fieldsOf(spec.inputSchema).filter((field) => /customer|tenant|conversation/.test(field))).toEqual([]);
});

it.each(specs.map((spec) => [spec.name, spec] as const))("%s menjelaskan kegunaannya dan mewajibkan alasan", (_name, { description, inputSchema }) => {
  expect(description.length).toBeGreaterThan(40);
  expect(inputSchema).toMatchObject({ type: "object", additionalProperties: false, properties: { reason: { type: "string" } } });
  expect(inputSchema.required).toContain("reason");
});

// Yang hanya boleh diisi pemilik di kartunya tidak pernah ditawarkan ke model.
it("isian milik pemilik tidak terlihat oleh model", () => {
  const ownerOnly = TOOLS.filter(({ ownerInput }) => ownerInput).map(({ name, input, ownerInput }) => {
    const offered = fieldsOf(z.toJSONSchema(input));
    return [name, fieldsOf(z.toJSONSchema(ownerInput as z.ZodType)).filter((field) => !offered.includes(field))];
  });
  expect(Object.fromEntries(ownerOnly)).toEqual({ issue_refund: ["amount_idr"], ask_owner: ["answer"] });
});

it.each(["-", "?", "tbt"])("draf menolak %j sebagai nama jalan, supaya agen bertanya dan bukan mengisi seadanya", (street) => {
  const destination = { recipient: "Sari", street, city: "Tebet, Jakarta Selatan", postal_code: "12810" };
  const draft = { reason: "Untuk tes.", items: [{ sku: "KTH-HLM-200", qty: 1 }], destination };
  const input = findTool("upsert_draft_order")?.input as z.ZodType;
  expect(input.safeParse({ ...draft, destination: { ...destination, street: "Jl. Contoh No. 7" } }).success).toBe(true);
  expect(input.safeParse(draft).success).toBe(false);
});

it.each(TOOLS.filter(({ risk }) => risk !== "read" && risk !== "meta").map((tool) => [tool.name, tool] as const))("%s punya Kartu Restu, karena di tingkat Pantau semua aksi perlu restu", (_name, tool) => {
  expect(tool.card).toBeTypeOf("function");
});

it("model hanya diberi tool untuk jenis run-nya", () => {
  const names = toolSpecs("mission").map(({ name }) => name);
  expect(names).toContain("search_products");
  expect(names).not.toContain("send_customer_message");
});
