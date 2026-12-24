import { expect, it } from "vitest";
import { findUrlProblem } from "@/db/migrate";

const ownerUrl = "postgres://postgres.kode:S3CRET1@pooler.example.com:5432/postgres";
const appUrl = "postgres://restu_app.kode:S3CRET2@pooler.example.com:6543/postgres";

it("menerima alamat pemilik tabel dan alamat restu_app", () => {
  expect(findUrlProblem({ ownerUrl, appUrl })).toBeNull();
});

it.each([
  ["salah satunya kosong", { appUrl: "" }, "alamat lengkap"],
  ["ada garis miring di kata sandi pemilik", { ownerUrl: ownerUrl.replace("S3CRET", "S3CRET/") }, "alamat lengkap"],
  ["ada garis miring di kata sandi aplikasi", { appUrl: appUrl.replace("S3CRET", "S3CRET/") }, "alamat lengkap"],
  ["DATABASE_URL masih memakai peran pemilik", { appUrl: ownerUrl }, "peran restu_app"],
  ["kata sandi contoh belum diganti", { appUrl: appUrl.replace("S3CRET2", "[YOUR-PASSWORD]") }, "[YOUR-PASSWORD]"],
])("menolak bila %s, tanpa menampilkan alamatnya", (_, changed, reason) => {
  const problem = findUrlProblem({ ownerUrl, appUrl, ...changed });
  expect(problem).toContain(reason);
  expect(problem).not.toMatch(/S3CRET|example/);
});
