import { expect, it } from "vitest";
import type { Impact } from "@/agent/console/impact";
import { ImpactNote } from "@/ui/console/impact-note";
import { markupOf, textOf } from "./stage-view";

const impact: Impact = {
  orders: { today: { total: 0, alone: 0 }, week: { total: 4, alone: 3 } },
  steps: [
    { label: "Membalas pelanggan", minutes: 1, today: 2, week: 14 },
    { label: "Menghitung pesanan dan ongkir", minutes: 3, today: 1, week: 24 },
    { label: "Memesan kurir", minutes: 3, today: 0, week: 0 },
  ],
  savedMinutes: { today: 5, week: 86 },
  decided: { today: 1, week: 5 },
  medianMs: { today: 40_400, week: 95_000 },
  held: { today: 0, week: 2 },
};
const show = (change: Partial<Impact> = {}) => textOf(markupOf(ImpactNote, { impact: { ...impact, ...change } }));

it("menyebut angka hari ini, lalu 7 hari", () => {
  expect(show()).toMatch(
    /Hari ini 7 hari Pesanan selesai tanpa kamu belum ada 3 dari 4 Perkiraan waktu yang dihemat 5 menit 1,4 jam Keputusan yang kamu ambil 1 5 Biasanya kamu memutuskan dalam 40 detik 2 menit Permintaan ditahan aturan 0 2/,
  );
});

it("ringkasan seminggunya disebut lebih dulu, dan waktunya disebut perkiraan", () => {
  expect(show()).toMatch(/^ 7 hari terakhir 1,4 jam perkiraan waktumu yang dihemat 3 dari 4 pesanan selesai tanpa kamu 5 keputusan yang kamu ambil 2 permintaan ditahan aturanmu Waktunya perkiraan, belum diukur\. Lihat hitungannya/);
  expect(show({ savedMinutes: { today: 0, week: 0 } })).not.toMatch(/waktumu yang dihemat|Waktunya perkiraan/);
});

it("perkiraan menitnya selalu tampil bersama perkiraannya, hanya untuk langkah yang memang terjadi", () => {
  expect(show()).toMatch(/Membalas pelanggan 14 × 1 menit Menghitung pesanan dan ongkir 24 × 3 menit Menitnya perkiraan kalau kamu mengerjakannya sendiri, belum diukur\./);
  expect(show()).not.toContain("Memesan kurir");
});

it("yang belum terjadi tidak ditulis sebagai nol detik atau nol menit", () => {
  const quiet = { steps: [], savedMinutes: { today: 0, week: 0 }, medianMs: { today: null, week: null }, decided: { today: 0, week: 0 } };
  expect(show(quiet)).toMatch(/Perkiraan waktu yang dihemat belum ada belum ada Keputusan yang kamu ambil 0 0 Biasanya kamu memutuskan dalam belum ada belum ada/);
  expect(show(quiet)).not.toMatch(/Menitnya|belum diukur/);
});

it("toko yang belum dilayani Restu mendapat keterangan, bukan tabel berisi nol", () => {
  const none = { today: 0, week: 0 };
  const empty = { orders: { today: { total: 0, alone: 0 }, week: { total: 0, alone: 0 } }, steps: impact.steps.map((step) => ({ ...step, ...none })), decided: none, held: none };
  expect(show(empty).trim()).toBe("Belum ada yang bisa dihitung. Angkanya muncul setelah Restu melayani pelanggan di toko ini.");
});
