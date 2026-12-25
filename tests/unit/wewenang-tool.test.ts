import { expect, it, vi } from "vitest";

// Yang hanya boleh dijalankan tombol pemilik (INV-09): memutuskan restu, mengubah Batas Kuasa, mengusulkannya, menulis catatan,
// menjeda agen, dan memblokir pelanggan.
const OWNER_ONLY = [
  "agent/approvals/decide",
  "agent/mandate/save",
  "agent/trust/record",
  "agent/trust/proposals",
  "domain/notes/owner-notes",
  "agent/runtime/control",
  "agent/runtime/telegram-updates",
  "domain/store/pause",
  "domain/customers/block",
];

// Berkas mana saja di daftar itu yang ikut termuat, langsung atau lewat berkas lain.
async function loadedBy(load: () => Promise<unknown>): Promise<string[]> {
  const loaded = new Set<string>();
  vi.resetModules();
  for (const path of OWNER_ONLY) {
    vi.doMock(`@/${path}`, (importOriginal) => {
      loaded.add(path);
      return importOriginal();
    });
  }
  await load();
  return OWNER_ONLY.filter((path) => loaded.has(path));
}

it("tidak satu pun tool membawa kode yang memegang wewenang pemilik, juga lewat berkas lain (INV-09)", async () => {
  expect(await loadedBy(() => import("@/agent/tools/registry"))).toEqual([]);
});

it("pemeriksaan di atas memang mengenali semuanya: rute tombol pemilik membawanya", async () => {
  const buttons = () =>
    Promise.all([
      import("@/app/api/approvals/[id]/decide/route"),
      import("@/app/api/mandate/route"),
      import("@/app/api/owner-notes/route"),
      import("@/app/api/agent/pause/route"),
      import("@/app/api/webhooks/telegram/route"),
      import("@/app/api/customers/block/route"),
    ]);
  expect(await loadedBy(buttons)).toEqual(OWNER_ONLY);
});
