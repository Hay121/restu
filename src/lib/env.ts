import { z } from "zod";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

const text = z.string();
const wholeNumber = z.coerce.number({ error: "harus angka" }).int("harus bilangan bulat");
const positiveInt = wholeNumber.positive("harus lebih dari 0");
const secret = text.refine((value) => Buffer.byteLength(value) >= 32, "minimal 32 byte acak");
// Contoh: model-a, model-b
const commaList = text.transform((value) => value.split(",").map((item) => item.trim()).filter(Boolean));
const courierList = commaList.refine(
  (codes) => codes.length > 0 && codes.every((code) => /^[a-z0-9_]+$/.test(code)),
  "tulis kode kurirnya, misalnya jne,sicepat",
);
// Contoh: model-a=20, model-b=500
const requestLimits = text
  .regex(/^[^=,]+=\s*\d+\s*(,[^=,]+=\s*\d+\s*)*$/, { error: "tulis seperti model-a=20,model-b=500", abort: true })
  .transform((value): Record<string, number> => {
    const entries = value.split(",").map((entry) => entry.split("="));
    return Object.fromEntries(entries.map(([id = "", limit]) => [id.trim(), Number(limit)]));
  });
// Pengunjung demo bisa menerbitkan tagihan dan memesan kurir, jadi kunci mode asli tidak boleh terpasang.
const testKey = (isTest: (key: string) => boolean) => text.refine(isTest, "harus kunci mode uji");
// Menjadi bagian alamat yang dipanggil, jadi tidak boleh memuat tanda yang bisa membelokkannya.
const botToken = text.regex(/^[\w:-]+$/, "salin persis dari BotFather, tanpa spasi");
const botUsername = text.regex(/^@?\w{5,32}$/, "tulis nama penggunanya saja, misalnya restu_toko_bot").transform((value) => value.replace("@", ""));
const trueOrFalse = z.enum(["true", "false"], { error: "pilih true atau false" }).transform((value) => value === "true");

const appUrl = text
  .refine((value) => /^https?:$/.test(readUrl(value)?.protocol ?? ""), "harus alamat lengkap, misalnya https://contoh.vercel.app")
  .refine((value) => {
    const url = readUrl(value);
    return url?.protocol !== "http:" || LOCAL_HOSTS.includes(url.hostname);
  }, "harus https, kecuali di localhost")
  .transform((value) => new URL(value).origin);

// Pooler Supabase menambahkan kode proyek di belakang nama peran: restu_app.<kode>.
const appDatabaseUrl = text.refine(
  (value) => readUrl(value)?.username.split(".")[0] === "restu_app",
  "harus memakai peran restu_app (postgres://restu_app:...), bukan pemilik tabel",
);

const variables = z.object({
  APP_URL: appUrl,
  DATABASE_URL: appDatabaseUrl,
  SESSION_SECRET: secret,
  INTERNAL_CRON_SECRET: secret,
  APPROVAL_HMAC_SECRET: secret,

  DEMO_SANDBOX_TTL_HOURS: positiveInt.default(24),
  DEMO_SANDBOX_PER_IP_PER_HOUR: positiveInt.default(5),
  DEMO_JUDGE_CODE: text.min(10, "minimal 10 karakter, supaya tidak mudah ditebak").optional(),
  TEAM_NAME: text.max(60, "maksimal 60 huruf").optional(),
  DEMO_VIDEO_URL: text.startsWith("https://", "harus alamat lengkap yang diawali https://").optional(),
  SIM_MESSAGES_PER_MINUTE: positiveInt.default(10),
  MISSIONS_PER_MINUTE: positiveInt.default(5),
  SIM_MESSAGES_PER_DAY: positiveInt.default(20),
  SIM_MESSAGES_PER_IP_PER_DAY: positiveInt.default(40),
  OWNER_ACTIONS_PER_HOUR: positiveInt.default(200),
  BOUNDARY_RUNS_PER_MINUTE: positiveInt.default(20),
  BOUNDARY_RUNS_PER_IP_PER_HOUR: positiveInt.default(120),
  INVOICE_TTL_HOURS: positiveInt.default(96),
  DRAFT_TTL_HOURS: positiveInt.default(2),
  TRUST_STREAK_TARGET: positiveInt.default(5),

  ALLOW_SIM_FALLBACK: trueOrFalse.default(false),
  LLM_MODE: z.enum(["live", "fake"], { error: "pilih live atau fake" }).default("fake"),
  LLM_FAKE_TURN_MS: wholeNumber.min(0, "tidak boleh negatif").default(600),
  GOOGLE_GENERATIVE_AI_API_KEY: text.optional(),
  LLM_MODEL_AGENT: text.optional(),
  LLM_FALLBACK_CHAIN: commaList.default([]),
  LLM_MODEL_VISION: text.optional(),
  LLM_DAILY_REQUEST_LIMITS: requestLimits.default({}),
  LLM_JUDGE_RESERVE_PCT: wholeNumber.min(0, "antara 0 dan 100").max(100, "antara 0 dan 100").default(25),
  LLM_THINKING_LEVEL: z.enum(["minimal", "low", "medium", "high"], { error: "pilih minimal, low, medium, atau high" }).default("minimal"),
  LLM_TIMEOUT_SECONDS: positiveInt.default(12),
  PAYMENT_PROVIDER: z.enum(["xendit", "mock"], { error: "pilih xendit atau mock" }).default("mock"),
  XENDIT_SECRET_KEY: testKey((key) => !key.startsWith("xnd_production_")).optional(),
  XENDIT_WEBHOOK_TOKEN: text.optional(),
  SHIPPING_PROVIDER: z.enum(["biteship", "mock"], { error: "pilih biteship atau mock" }).default("mock"),
  BITESHIP_API_KEY: testKey((key) => !key.startsWith("biteship_live.")).optional(),
  BITESHIP_WEBHOOK_SECRET: secret.optional(),
  BITESHIP_WEBHOOK_HEADER: text.regex(/^[A-Za-z0-9-]+$/, "hanya huruf, angka, dan tanda hubung").default("x-restu-biteship"),
  SHIPPING_COURIERS: courierList.default(["jne", "sicepat", "jnt", "anteraja"]),

  FEATURE_BOUNDARY_LAB: trueOrFalse.default(true),
  FEATURE_TRANSFER_PROOF: trueOrFalse.default(true),
  FEATURE_TRUST: trueOrFalse.default(true),
  FEATURE_TOUR_MODE: trueOrFalse.default(true),
  FEATURE_TELEGRAM: trueOrFalse.default(false),
  TELEGRAM_BOT_TOKEN: botToken.optional(),
  TELEGRAM_WEBHOOK_SECRET: text.regex(/^[\w-]{32,256}$/, "32 sampai 256 huruf, angka, garis bawah, atau tanda hubung").optional(),
  TELEGRAM_BOT_USERNAME: botUsername.optional(),
});

export type Env = z.output<typeof variables>;

// Urutannya urutan pemakaian: model utama dulu, lalu cadangannya.
export const agentModels = (config: Pick<Env, "LLM_MODEL_AGENT" | "LLM_FALLBACK_CHAIN">) =>
  config.LLM_MODEL_AGENT ? [config.LLM_MODEL_AGENT, ...config.LLM_FALLBACK_CHAIN] : [];

// Model yang membaca gambar. Tanpa LLM_MODEL_VISION, model agennya yang membacanya.
export const visionModels = (config: Pick<Env, "LLM_MODEL_AGENT" | "LLM_FALLBACK_CHAIN" | "LLM_MODEL_VISION">) =>
  [...new Set([config.LLM_MODEL_VISION ?? [], agentModels(config)].flat())];

const schema = variables.refine(
  (config) => config.LLM_MODE === "fake" || visionModels(config).every((id) => id in config.LLM_DAILY_REQUEST_LIMITS),
  { path: ["LLM_DAILY_REQUEST_LIMITS"], error: "harus memuat jatah untuk setiap model yang dipakai" },
);

// Kunci yang wajib ada bila penyedia nyata dipilih. LLM dan Telegram tidak punya simulasi: jawaban palsu tidak boleh
// menggantikan agen tanpa sepengetahuan siapa pun, dan kartu yang tidak terkirim tidak boleh dikira terkirim.
const REAL_PROVIDERS = [
  {
    variable: "LLM_MODE",
    real: "live",
    keys: ["GOOGLE_GENERATIVE_AI_API_KEY", "LLM_MODEL_AGENT", "LLM_DAILY_REQUEST_LIMITS"],
    simulation: null,
  },
  { variable: "PAYMENT_PROVIDER", real: "xendit", keys: ["XENDIT_SECRET_KEY", "XENDIT_WEBHOOK_TOKEN"], simulation: "mock" },
  { variable: "SHIPPING_PROVIDER", real: "biteship", keys: ["BITESHIP_API_KEY", "BITESHIP_WEBHOOK_SECRET"], simulation: "mock" },
  { variable: "FEATURE_TELEGRAM", real: "true", keys: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_BOT_USERNAME"], simulation: null },
];

export function parseEnv(source: Record<string, string | undefined>): { values: Env; warnings: string[] } {
  const filled = keepFilled(source);
  const { problems, warnings } = checkProviders(filled);

  const parsed = schema.safeParse(filled);
  if (parsed.success && problems.length === 0) return { values: parsed.data, warnings };

  // Pesan hanya menyebut nama variabel, tidak pernah nilainya.
  const invalid = (parsed.error?.issues ?? []).map((issue) => {
    const name = String(issue.path[0]);
    return `${name}: ${name in filled ? issue.message : "belum diisi"}`;
  });
  throw new Error(
    `Konfigurasi belum benar:\n- ${[...invalid, ...problems].join("\n- ")}\nPenjelasan tiap variabel ada di .env.example.`,
  );
}

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const { values, warnings } = parseEnv(process.env);
    for (const warning of warnings) console.warn(`[konfigurasi] ${warning}`);
    cached = values;
  }
  return cached;
}

function keepFilled(source: Record<string, string | undefined>): Record<string, string> {
  const filled: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value?.trim()) filled[name] = value.trim();
  }
  return filled;
}

// Memeriksa kunci penyedia nyata. Bila diizinkan, penyedia tanpa kunci diganti simulasi.
function checkProviders(filled: Record<string, string>): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];

  for (const { variable, real, keys, simulation } of REAL_PROVIDERS) {
    const missing = keys.filter((key) => !(key in filled));
    if (filled[variable] !== real || missing.length === 0) continue;

    if (simulation && filled.ALLOW_SIM_FALLBACK === "true") {
      filled[variable] = simulation;
      warnings.push(`${variable} memakai simulasi karena ${missing.join(" dan ")} belum diisi.`);
    } else {
      problems.push(`${missing.join(" dan ")}: wajib diisi karena ${variable}=${real}`);
    }
  }
  return { problems, warnings };
}

function readUrl(value: string): URL | null {
  return URL.canParse(value) ? new URL(value) : null;
}
