import { expect, it } from "vitest";
import { collectSecrets, maskPrivate } from "@/agent/trace/mask";

const step = {
  data: { name: "Sari Wulandari", saved_address: { street: "Jl. Contoh No. 7", city: "Tebet", postal_code: "12810" }, phone: "0812-0000-0101" },
};

it("mengumpulkan jalan dan telepon dari mana pun letaknya", () => {
  expect(collectSecrets([step, { shipping: [{ street: "Jl. Lain 2" }] }])).toEqual(["Jl. Contoh No. 7", "0812-0000-0101", "Jl. Lain 2"]);
});

it("menyamarkan kolom pribadi dan menyisakan yang dibutuhkan untuk memahami Jejak", () => {
  expect(maskPrivate(step, [])).toEqual({
    data: { name: "Sari Wulandari", saved_address: { street: "(disamarkan)", city: "Tebet", postal_code: "12810" }, phone: "(disamarkan)" },
  });
  expect(maskPrivate({ destination: { recipient: "Sari" } }, [])).toEqual({ destination: { recipient: "(disamarkan)" } });
});

it("menghapus alamat yang ditulis agen di dalam kalimat", () => {
  const args = { text: "Dikirim ke Jl. Contoh No. 7, Tebet. Nomor 0812-0000-0101." };
  expect(maskPrivate(args, collectSecrets(step)).text).toBe("Dikirim ke (alamat disamarkan), Tebet. Nomor (nomor disamarkan).");
});

// Isi alamat bebas ditulis pelanggan, jadi bisa kebetulan sama dengan nilai yang dipakai layar.
it("tidak menyentuh kolom yang dibaca kode, walau isinya sama dengan alamat", () => {
  const trace = { status: "completed", events: [{ kind: "tool", state: "completed" }], summary: "Dikirim ke completed." };
  expect(maskPrivate(trace, ["completed"])).toEqual({ ...trace, summary: "Dikirim ke (alamat disamarkan)." });
});

// Yang diketik pelanggan di chat belum tentu ada di data pelanggannya, jadi dikenali dari bentuknya.
it("menghapus nomor ponsel di dalam kalimat, dan membiarkan kode, tanggal, dan nominal", () => {
  const { reason, ...rest } = maskPrivate(
    {
      reason: "Hubungi 0812-3456-7890, +62 812 3456 7890, 0812.3456.7890, atau 6281234567890.",
      code: "KTH-1016",
      date: "08-12-2026",
      at: "2026-12-24T08:12:34.567Z",
      quote_id: "81234567-0812-4345-8678-081234567890",
      text: "Rp85.000 untuk 08.00 sampai 12.00",
    },
    [],
  );
  expect(reason).toBe("Hubungi (nomor disamarkan), (nomor disamarkan), (nomor disamarkan), atau (nomor disamarkan).");
  expect(rest).toEqual({
    code: "KTH-1016",
    date: "08-12-2026",
    at: "2026-12-24T08:12:34.567Z",
    quote_id: "81234567-0812-4345-8678-081234567890",
    text: "Rp85.000 untuk 08.00 sampai 12.00",
  });
});

it.each([
  "Jl. Melati Raya No. 5",
  "jl melati no 5",
  "Jln. Melati 5B",
  "Gg. Melati 3",
  "jalan melati no. 5",
  "Gang Melati Nomor 12",
])("menghapus alamat yang belum tersimpan di dalam kalimat: %s", (address) => {
  expect(maskPrivate({ text: `Kirim ke ${address}, Bandung ya` }, []).text).toBe("Kirim ke (alamat disamarkan), Bandung ya");
});

it("tidak menyangka kalimat biasa sebagai alamat", () => {
  const text = "Paketnya sudah jalan 2 hari, jadi jalan keluarnya tawarkan 2 pilihan. Pesanan KTH-1016 jalan terus";
  expect(maskPrivate({ text }, []).text).toBe(text);
});

it("tidak menganggap isian yang terlalu pendek sebagai alamat", () => {
  expect(collectSecrets({ street: "-", phone: "0" })).toEqual([]);
});

it("tidak mengubah nilai kosong, angka, dan tanggal", () => {
  expect(maskPrivate({ street: null, phone: "", total_idr: 1, items: [null] }, [])).toEqual({ street: null, phone: "", total_idr: 1, items: [null] });
});
