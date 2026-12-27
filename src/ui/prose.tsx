import { inPlainWords } from "./trace/for-owner";
import { Unbroken } from "./unbroken";

type Block = { kind: "p" | "ol" | "ul"; start?: number; lines: string[] };

const ITEM = /^(?:(\d+)[.)]|[-*•]) +/;

// Baris yang diawali "1." atau "-" jadi butir daftar. Baris kosong memulai paragraf baru.
function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let isAfterGap = false;
  for (const line of text.replaceAll("**", "").split("\n").map((raw) => raw.trim())) {
    const item = line.match(ITEM);
    const kind = item ? (item[1] ? "ol" : "ul") : "p";
    const last = blocks.at(-1);
    const isSame = last?.kind === kind && (item !== null || !isAfterGap);
    if (line && isSame) last.lines.push(line.replace(ITEM, ""));
    else if (line) blocks.push({ kind, start: item?.[1] ? Number(item[1]) : undefined, lines: [line.replace(ITEM, "")] });
    isAfterGap = !line;
  }
  return blocks;
}

// Tulisan panjang dari AI, misalnya hasil kerjanya atau laporan misi. Modelnya suka menulis daftar bernomor, jadi ditata
// sebagai daftar sungguhan.
export const Prose = ({ text, className = "" }: { text: string; className?: string }) => (
  <div className={`grid grid-cols-1 gap-2 wrap-anywhere ${className}`}>
    {blocksOf(inPlainWords(text)).map(({ kind, start, lines }, index) => {
      if (kind === "p") {
        return (
          <p key={index} className="whitespace-pre-line">
            <Unbroken text={lines.join("\n")} />
          </p>
        );
      }
      const items = lines.map((line, at) => (
        <li key={at} className="not-first:mt-1">
          <Unbroken text={line} />
        </li>
      ));
      return kind === "ol" ? (
        <ol key={index} start={start} className="list-decimal pl-5">
          {items}
        </ol>
      ) : (
        <ul key={index} className="list-disc pl-5">
          {items}
        </ul>
      );
    })}
  </div>
);
