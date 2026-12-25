import { expect, it } from "vitest";
import { toCsv } from "@/lib/csv";

const linesOf = (csv: string) => csv.slice(1).split("\r\n");

it("tiap sel dikutip, dan isinya boleh memuat koma, tanda kutip, serta baris baru", () => {
  expect(toCsv([["Nomor", "Ringkasan"], [12, 'Katanya "boleh, ya?"\nLalu diam']])).toBe(
    '\uFEFF"Nomor","Ringkasan"\r\n"12","Katanya ""boleh, ya?""\nLalu diam"\r\n',
  );
});

// Daftar huruf dari OWASP, "CSV Injection".
it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1", "\n=1", "＝1", "＋1", "－1", "＠1"])("sel yang bisa dijalankan sebagai rumus diberi awalan: %j", (text) => {
  expect(toCsv([[text]])).toBe(`\uFEFF"'${text}"\r\n`);
});

it("yang bukan rumus dibiarkan, termasuk angka di bawah nol dan huruf yang sama di tengah", () => {
  expect(linesOf(toCsv([[-5, "KTH-1016", "Diskon 15% = Rp30.000", "'sudah berawalan", ""]]))[0]).toBe(`"-5","KTH-1016","Diskon 15% = Rp30.000","'sudah berawalan",""`);
});
