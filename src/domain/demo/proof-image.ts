import { ImageResponse } from "next/og.js";
import { createElement, type CSSProperties, type ReactNode } from "react";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";

type Proof = { amountIdr: number; storeName: string; sentAt: Date; reference: string };

const TINTA = "#1b2433", TINTA_2 = "#55606f", GARIS = "#d9dee6", LATAR = "#eef1f6", PERINGATAN = "#b3261e";
const WATERMARK = "CONTOH — BUKAN BUKTI ASLI";

// Bukti transfer contoh untuk Panggung Demo (PRD §8.4). Banknya karangan dan tanda airnya menutupi seluruh gambar, supaya
// tidak bisa dipakai menipu orang. Ditulis tanpa JSX karena evaluasi menjalankannya langsung dengan Node.
export async function drawProof({ amountIdr, storeName, sentAt, reference }: Proof): Promise<Buffer> {
  const rows = [["Ke", storeName], ["Waktu", formatWib(sentAt)], ["Nomor referensi", reference], ["Keterangan", "Bayar pesanan"]];
  const page = box(
    { width: "100%", height: "100%", flexDirection: "column", padding: 48, background: LATAR, color: TINTA },
    box({ fontSize: 30 }, "Bank Contoh"),
    box(
      { flexDirection: "column", marginTop: 36, padding: "40px 36px", borderRadius: 20, background: "#ffffff" },
      box({ fontSize: 26, color: TINTA_2 }, "Transfer berhasil"),
      box({ marginTop: 12, marginBottom: 28, fontSize: 56 }, formatRupiah(amountIdr)),
      ...rows.map(([label = "", value = ""]) =>
        box({ justifyContent: "space-between", padding: "20px 0", borderTop: `2px solid ${GARIS}`, fontSize: 24 }, box({ color: TINTA_2 }, label), box({}, value)),
      ),
    ),
    box({ marginTop: "auto", fontSize: 20, color: TINTA_2 }, "Gambar ini dibuat untuk demo Restu. Tidak ada uang yang berpindah."),
    ...[150, 330, 510, 690].map((top) =>
      box({ position: "absolute", left: -60, top, width: 760, justifyContent: "center", fontSize: 42, color: PERINGATAN, opacity: 0.3, transform: "rotate(-18deg)" }, WATERMARK),
    ),
  );
  return Buffer.from(await new ImageResponse(page, { width: 640, height: 860 }).arrayBuffer());
}

const box = (style: CSSProperties, ...children: ReactNode[]) => createElement("div", { style: { display: "flex", ...style } }, ...children);
