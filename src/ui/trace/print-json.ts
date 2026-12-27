export type JsonLine = { depth: number; text: string };

const isPlain = (value: unknown) => value === null || typeof value !== "object" || Object.keys(value).length === 0;

// JSON per baris. Objek yang isinya tidak bertingkat ditulis dalam satu baris, jadi lima barang cukup lima baris; yang
// terlalu panjang dilipat oleh CSS menurut lebar tempatnya. Digabung lagi, hasilnya tetap JSON yang sah.
export function jsonLines(value: unknown, depth = 0, name = ""): JsonLine[] {
  if (isPlain(value)) return [{ depth, text: `${name}${JSON.stringify(value) ?? "null"}` }];
  const isList = Array.isArray(value);
  const [open, close] = isList ? ["[", "]"] : ["{", "}"];
  const entries: [string, unknown][] = Object.entries(value as object).filter(([, item]) => item !== undefined);
  const parts = entries.map(([key, item]) => jsonLines(item, depth + 1, isList ? "" : `"${key}": `));
  if (entries.every(([, item]) => isPlain(item))) return [{ depth, text: `${name}${open} ${parts.flat().map(({ text }) => text).join(", ")} ${close}` }];
  const inside = parts.flatMap((lines, index) => (index < parts.length - 1 ? [...lines.slice(0, -1), withComma(lines.at(-1)!)] : lines));
  return [{ depth, text: `${name}${open}` }, ...inside, { depth, text: close }];
}

const withComma = ({ depth, text }: JsonLine): JsonLine => ({ depth, text: `${text},` });
