import { expect, it, vi } from "vitest";
import { drawProof } from "@/domain/demo/proof-image";

it("bukti transfer contoh digambar sendiri: ukurannya wajar, dan tidak ada yang diunduh", async () => {
  const real = globalThis.fetch;
  const downloads: string[] = [];
  // Alamat data: adalah berkas yang sudah tertanam di pustakanya. Selain itu berarti mengunduh, misalnya fon.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (String(url).startsWith("data:")) return real(url, options);
    downloads.push(String(url));
    throw new Error("tidak boleh ada jaringan");
  });

  const image = await drawProof({ amountIdr: 141_000, storeName: "Kopi Tepi Hujan", sentAt: new Date("2026-12-26T03:12:00Z"), reference: "CTH123456789" });
  expect(image.subarray(1, 4).toString()).toBe("PNG");
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([640, 860]);
  expect(image.length).toBeLessThan(200_000);
  expect(downloads).toEqual([]);
});
