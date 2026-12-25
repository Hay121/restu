export type CsvRow = { line: number; cells: string[] }; // line: nomor barisnya seperti di lembar kerja.

const SEPARATORS = [",", ";", "\t"]; // Excel berbahasa Indonesia memakai titik koma.

// Membaca CSV dari Excel, Google Sheets, atau editor teks. null berarti ada tanda petik yang tidak ditutup: baris
// sesudahnya ikut tertelan, jadi isinya tidak bisa dipercaya.
export function readCsv(text: string): CsvRow[] | null {
  const body = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const separator = separatorOf(body);
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = "";
  let isQuoted = false;
  const endCell = () => {
    cells.push(cell);
    cell = "";
  };
  for (let at = 0; at < body.length; at++) {
    const char = body.charAt(at);
    if (isQuoted && char === '"' && body[at + 1] === '"') {
      cell += char;
      at++; // Dua petik di dalam petik berarti satu petik.
    } else if (char === '"' && (isQuoted || cell === "")) isQuoted = !isQuoted;
    else if (isQuoted) cell += char;
    else if (char === separator) endCell();
    else if (char === "\n") {
      endCell();
      rows.push(cells);
      cells = [];
    } else cell += char;
  }
  if (isQuoted) return null;
  endCell();
  return [...rows, cells].map((row, index) => ({ line: index + 1, cells: row })).filter(({ cells: row }) => row.some((one) => one.trim() !== ""));
}

// Yang paling banyak muncul di baris nama kolomnya.
function separatorOf(body: string): string {
  const [header = ""] = body.split("\n", 1);
  const count = (separator: string) => header.split(separator).length;
  return SEPARATORS.reduce((best, separator) => (count(separator) > count(best) ? separator : best));
}
