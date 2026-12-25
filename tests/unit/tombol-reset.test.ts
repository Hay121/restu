import { expect, it } from "vitest";
import { ResetDemoButton } from "@/ui/reset-demo-button";
import { markupOf, textOf } from "./stage-view";

const show = (props: { isShared?: boolean }) => textOf(markupOf(ResetDemoButton, props));

it("sebelum dikembalikan ke awal, pemilik membaca apa yang hilang dan apa yang tidak ikut kembali", () => {
  const shown = show({});
  for (const lost of ["percakapan", "pesanan baru", "Kartu Restu", "Jejak", "Batas Kuasa"]) expect(shown).toContain(lost);
  expect(shown).toContain("Jatah pesan hari ini tidak ikut kembali.");
  expect(shown).not.toContain("juri");
});

it("di toko bersama, juri lain disebut", () => {
  expect(show({ isShared: true })).toContain("Toko ini dibuka bersama juri lain, jadi isinya juga kembali ke awal di layar mereka.");
});
