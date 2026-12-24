import { X509Certificate } from "node:crypto";
import { expect, it } from "vitest";
import { connect } from "@/db/connect";
import { SUPABASE_ROOT_CA } from "@/db/supabase-ca";

const optionsFor = (host: string) => connect(`postgres://restu_app:tidak-dipakai@${host}/postgres`, 1).options;

it("memeriksa sertifikat server di luar komputer sendiri", () => {
  const { ssl } = optionsFor("pooler.example.com");
  expect(ssl).toEqual({ ca: expect.arrayContaining([SUPABASE_ROOT_CA]) });
});

it("tidak memakai TLS ke Postgres di komputer sendiri", () => {
  expect(optionsFor("localhost").ssl).toBe(false);
});

it("menyimpan sertifikat akar Supabase yang utuh dan masih berlaku selama lomba", () => {
  const certificate = new X509Certificate(SUPABASE_ROOT_CA);
  expect(certificate.subject).toContain("Supabase Root 2021 CA");
  expect(certificate.verify(certificate.publicKey)).toBe(true);
  expect(new Date(certificate.validTo).getTime()).toBeGreaterThan(Date.parse("2028-01-01"));
});
