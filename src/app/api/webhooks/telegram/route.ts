import { after, type NextRequest } from "next/server";
import { handleUpdate } from "@/agent/runtime/telegram-updates";
import { readUpdate } from "@/integrations/telegram/update";
import { env } from "@/lib/env";
import { isSameSecret, readBody, refuse } from "@/lib/http";

export const maxDuration = 300;

const MAX_BYTES = 200_000; // Pesan terpanjang di Telegram 4.096 huruf.

// Kabar dari Telegram: kode penautan dan tombol yang ditekan. Dijawab lebih dulu, karena Telegram mengulang kabar yang tidak
// dijawab berhasil. Karena itu juga kabar yang tidak dipakai tetap dijawab 200.
export async function POST(request: NextRequest) {
  const { FEATURE_TELEGRAM, TELEGRAM_WEBHOOK_SECRET } = env();
  if (!FEATURE_TELEGRAM) return refuse(404, "Telegram belum dinyalakan di sini.");
  if (!isSameSecret(request.headers.get("x-telegram-bot-api-secret-token"), TELEGRAM_WEBHOOK_SECRET)) return refuse(401, "Rahasia webhook tidak cocok.");

  const update = readUpdate((await readBody(request, MAX_BYTES)) ?? "");
  if (update) after(() => handleUpdate(update));
  return Response.json({ status: update ? "diterima" : "dilewati" });
}
