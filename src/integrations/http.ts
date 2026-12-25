import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { ProviderError, type FailureKind } from "./errors.ts";

export type Service = {
  name: string;
  baseUrl: string;
  readKey: () => string | undefined;
  authorization?: (key: string) => string; // Tidak diisi bila kuncinya bagian dari alamat, seperti di Telegram.
  // Kode galat yang artinya tidak terbaca dari status HTTP-nya.
  meanings: Record<string, FailureKind>;
};

// Akibatnya bila permintaan sampai di penyedia, tetapi jawabannya hilang di jalan.
// read: tidak ada, karena tidak ada yang diubah.
// repeatable: sudah dikerjakan, dan mengirimnya lagi tidak membuatnya dikerjakan dua kali.
// once: sudah dikerjakan, dan mengirimnya lagi bisa membuatnya dikerjakan dua kali. Karena itu tidak pernah diulang.
export type Effect = "read" | "repeatable" | "once";

export type Call<Answer> = {
  method: "GET" | "POST";
  path: string;
  effect: Effect;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  answer: z.ZodType<Answer>;
  // Kode galat yang bagi pemanggilnya adalah jawaban, bukan kegagalan. Bentuknya ikut diterangkan di answer.
  expected?: string[];
};

const TIMEOUT_MS = 10_000;
const RETRY_PAUSES_MS = [300, 1_000];

// Gagal sebelum tersambung, jadi permintaannya pasti tidak pernah sampai.
const NEVER_SENT = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT"];
// Kunci ditolak, saldo kurang, tidak berhak, atau terlalu sering. Yang salah bukan isi permintaannya.
const NOT_SERVED = [401, 402, 403, 429];

// Xendit dan Telegram menulis error_code, Biteship menulis code. Kalimat galatnya sengaja tidak dibaca: isinya bisa memuat
// alamat pelanggan.
const errorCode = z.union([z.string().regex(/^\w{1,60}$/), z.number()]).transform(String).optional().catch(undefined);
const refusal = z.object({ success: z.unknown().optional(), ok: z.unknown().optional(), error_code: errorCode, code: errorCode });

// Satu-satunya jalan ke Xendit, Biteship, dan Telegram. Setiap kegagalan keluar sebagai ProviderError yang hanya memuat kodenya.
export async function callService<Answer>(service: Service, call: Call<Answer>): Promise<Answer> {
  const pauses = call.effect === "once" ? [] : RETRY_PAUSES_MS;
  let unsure: ProviderError | undefined;

  for (let retries = 0; ; retries += 1) {
    const outcome = await callOnce(service, call);
    if ("answer" in outcome) return outcome.answer;

    // Bila satu percobaan tidak terjawab, penolakan atas percobaan sesudahnya tidak membuktikan yang tadi belum dikerjakan.
    if (outcome.failure.kind === "uncertain") unsure = outcome.failure;
    const pause = pauses[retries];
    if (!outcome.isTemporary || pause === undefined) throw unsure ?? outcome.failure;
    await sleep(pause);
  }
}

type Outcome<Answer> = { answer: Answer } | { failure: ProviderError; isTemporary: boolean };

async function callOnce<Answer>(service: Service, { method, path, effect, headers, body, answer, expected = [] }: Call<Answer>): Promise<Outcome<Answer>> {
  const fail = (kind: FailureKind, code: string, isTemporary = false) => ({ failure: new ProviderError(service.name, kind, code), isTemporary });
  const unanswered = effect === "read" ? "unavailable" : "uncertain";

  const key = service.readKey();
  if (!key) return fail("unavailable", "NO_KEY");

  let status: number;
  let reply: unknown;
  try {
    const response = await fetch(`${service.baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json",
        ...(service.authorization && { authorization: service.authorization(key) }),
        ...(body && { "content-type": "application/json" }),
        ...headers,
      },
      body: body && JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    reply = parseJson(await response.text());
  } catch (error) {
    const code = networkCode(error);
    return fail(NEVER_SENT.includes(code) ? "unavailable" : unanswered, code, true);
  }

  const refused = refusal.safeParse(reply).data;
  const code = refused?.error_code ?? refused?.code ?? `HTTP_${status}`;
  // Biteship dan Telegram menandai kegagalan di isinya, dan tidak menjanjikan status HTTP untuk tiap galatnya.
  const isRefused = status >= 400 || refused?.success === false || refused?.ok === false;
  if (isRefused && !expected.includes(code)) {
    const kind = NOT_SERVED.includes(status) ? "unavailable" : status >= 500 ? unanswered : "rejected";
    return fail(service.meanings[code] ?? kind, code, status === 429 || status >= 500);
  }
  const parsed = answer.safeParse(reply);
  return parsed.success ? { answer: parsed.data } : fail(unanswered, "UNREADABLE_ANSWER");
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function networkCode(error: unknown): string {
  if (!(error instanceof Error)) return "NETWORK";
  if (error.name === "TimeoutError") return "TIMEOUT";
  const { code } = (error.cause ?? {}) as { code?: unknown };
  return typeof code === "string" ? code : "NETWORK";
}
