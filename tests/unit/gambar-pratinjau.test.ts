import { expect, it, vi } from "vitest";
import ShareImage from "@/app/opengraph-image";

it("gambar pratinjau berukuran 1200×630, ringan, dan dibuat tanpa mengunduh apa pun", async () => {
  const real = globalThis.fetch;
  const downloads: string[] = [];
  // Alamat data: adalah berkas yang sudah tertanam di pustakanya. Selain itu berarti mengunduh, misalnya fon.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (String(url).startsWith("data:")) return real(url, options);
    downloads.push(String(url));
    throw new Error("tidak boleh ada jaringan");
  });

  const image = Buffer.from(await ShareImage().arrayBuffer());
  expect(image.subarray(1, 4).toString()).toBe("PNG");
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630]); // Lebar dan tinggi di kepala berkas PNG.
  expect(image.length).toBeLessThan(300_000);
  expect(downloads).toEqual([]);
});
