import { createHash } from "node:crypto";
import { z } from "zod";
import { env } from "../lib/env.ts";
import { isSameSecret } from "../lib/http.ts";
import { parseJson } from "./http.ts";

// Satu kabar dari penyedia. Isinya sengaja hanya rujukan: keadaan yang sebenarnya selalu ditanyakan balik ke penyedianya,
// jadi kabar palsu paling jauh membuat Restu bertanya sekali lagi.
export type ProviderEvent = {
  eventId: string; // Sama untuk kabar yang dikirim ulang, dan berbeda untuk kabar yang berbeda.
  kind: "payment" | "refund" | "shipment";
  providerRef: string;
};

export type WebhookReader = {
  provider: "xendit" | "biteship";
  isGenuine(headers: Headers): boolean;
  // null: kabar yang tidak dipakai Restu. Pengirimnya tetap dijawab berhasil, supaya tidak dikirim ulang.
  read(body: string, headers: Headers): ProviderEvent | null;
};

const reference = z.string().min(1);
const xenditNews = z.union([
  z
    .object({ event: z.enum(["payment_session.completed", "payment_session.expired"]), data: z.object({ payment_session_id: reference }) })
    .transform(({ event, data }) => ({ event, kind: "payment" as const, providerRef: data.payment_session_id })),
  z
    .object({ event: z.enum(["refund.succeeded", "refund.failed"]), data: z.object({ refund_id: reference }) })
    .transform(({ event, data }) => ({ event, kind: "refund" as const, providerRef: data.refund_id })),
]);

export const xenditWebhook: WebhookReader = {
  provider: "xendit",
  isGenuine: (headers) => isSameSecret(headers.get("x-callback-token"), env().XENDIT_WEBHOOK_TOKEN),
  read(body) {
    const { data: news } = xenditNews.safeParse(parseJson(body));
    if (!news) return null;
    const { event, kind, providerRef } = news;
    return { eventId: `${event}:${providerRef}`, kind, providerRef }; // Xendit tidak memberi nomor untuk tiap kabarnya.
  },
};

const biteshipNews = z.object({ event: z.enum(["order.status", "order.waybill_id"]), order_id: reference });

export const biteshipWebhook: WebhookReader = {
  provider: "biteship",
  isGenuine: (headers) => isSameSecret(headers.get(env().BITESHIP_WEBHOOK_HEADER), env().BITESHIP_WEBHOOK_SECRET),
  // Saat webhook didaftarkan, Biteship mencobanya dengan badan kosong, dan hanya menyimpannya bila dijawab berhasil.
  read(body, headers) {
    const { data: news } = biteshipNews.safeParse(parseJson(body));
    if (!news) return null;
    const eventId = headers.get("x-biteship-delivery-id") || createHash("sha256").update(body).digest("hex");
    return { eventId, kind: "shipment", providerRef: news.order_id };
  },
};
