// Menyusun THIRD_PARTY_LICENSES.md dari package.json dan node_modules.
//   node scripts/licenses.ts          menulis ulang berkasnya
//   node scripts/licenses.ts --check  gagal bila berkasnya belum sesuai (dipakai CI)
import { readFileSync, writeFileSync } from "node:fs";

const OUTPUT = "THIRD_PARTY_LICENSES.md";

type Manifest = {
  version: string;
  license?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function readManifest(path: string): Manifest {
  return JSON.parse(readFileSync(path, "utf8")) as Manifest;
}

function table(names: string[]): string {
  const rows = names.sort().map((name) => {
    const { version, license } = readManifest(`node_modules/${name}/package.json`);
    if (!license) throw new Error(`Lisensi ${name} tidak tercantum. Periksa manual.`);
    return `| [${name}](https://www.npmjs.com/package/${name}) | ${version} | ${license} |`;
  });
  return ["| Pustaka | Versi | Lisensi |", "|---|---|---|", ...rows].join("\n");
}

const project = readManifest("package.json");
const content = `# Lisensi pihak ketiga

Berkas ini dibuat oleh \`pnpm licenses:write\`. Jangan disunting langsung; CI menolak bila isinya tidak cocok dengan \`package.json\`.

## Dipakai saat aplikasi berjalan

${table(Object.keys(project.dependencies ?? {}))}

## Huruf

Tidak tercantum di \`package.json\`: dua yang pertama diunduh \`next/font\` saat *build*, dan Geist dibawa \`next/og\` untuk gambar pratinjau tautan. Bagian ini diisi tangan di \`scripts/licenses.ts\`.

| Huruf | Hak cipta | Lisensi |
|---|---|---|
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) | 2020 The Plus Jakarta Sans Project Authors | OFL-1.1 |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | 2020 The JetBrains Mono Project Authors | OFL-1.1 |
| [Geist](https://github.com/vercel/geist-font) | 2024 The Geist Project Authors | OFL-1.1 |

## Hanya untuk pengembangan dan pengujian

${table(Object.keys(project.devDependencies ?? {}))}
`;

if (!process.argv.includes("--check")) {
  writeFileSync(OUTPUT, content);
  console.log(`${OUTPUT} ditulis ulang.`);
} else if (readFileSync(OUTPUT, "utf8") !== content) {
  console.error(`${OUTPUT} belum sesuai. Jalankan: pnpm licenses:write`);
  process.exit(1);
} else {
  console.log(`${OUTPUT} sesuai.`);
}
