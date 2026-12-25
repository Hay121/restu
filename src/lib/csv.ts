// Sel yang diawali huruf-huruf ini dijalankan Excel dan Google Sheets sebagai rumus (daftar OWASP, "CSV Injection"). Isinya
// bisa berasal dari pelanggan, jadi diawali tanda petik supaya terbaca sebagai teks. Empat yang terakhir bentuk lebarnya.
const FORMULA_START = /^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;

// Isi berkas CSV. BOM di depannya membuat Excel membaca hurufnya sebagai UTF-8.
export const toCsv = (rows: (string | number)[][]): string => `\uFEFF${rows.map((cells) => `${cells.map(toCell).join(",")}\r\n`).join("")}`;

function toCell(value: string | number): string {
  const text = typeof value === "string" && FORMULA_START.test(value) ? `'${value}` : `${value}`;
  return `"${text.replaceAll('"', '""')}"`;
}
