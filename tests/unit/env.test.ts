import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const CORE = {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgres://restu_app:sandi-uji@localhost:5432/restu",
  SESSION_SECRET: "sesi-".padEnd(32, "x"),
  INTERNAL_CRON_SECRET: "cron-".padEnd(32, "x"),
  APPROVAL_HMAC_SECRET: "restu-".padEnd(32, "x"),
};

describe("variabel inti", () => {
  it.each(Object.keys(CORE))("menyebut %s bila belum diisi", (name) => {
    expect(() => parseEnv({ ...CORE, [name]: undefined })).toThrow(`${name}: belum diisi`);
  });

  it("menganggap nilai kosong sebagai belum diisi", () => {
    expect(() => parseEnv({ ...CORE, SESSION_SECRET: "  " })).toThrow("SESSION_SECRET: belum diisi");
  });

  it("menyebut semua yang bermasalah sekaligus", () => {
    const attempt = () => parseEnv({ PAYMENT_PROVIDER: "xendit" });
    for (const name of [...Object.keys(CORE), "XENDIT_SECRET_KEY"]) {
      expect(attempt).toThrow(name);
    }
  });

  it.each(["SESSION_SECRET", "INTERNAL_CRON_SECRET", "APPROVAL_HMAC_SECRET"])(
    "menolak %s yang lebih pendek dari 32 byte",
    (name) => {
      expect(() => parseEnv({ ...CORE, [name]: "x".repeat(31) })).toThrow(`${name}: minimal 32 byte`);
    },
  );

  it("menolak peran pemilik tabel di DATABASE_URL", () => {
    const owner = "postgres://postgres:sandi-uji@localhost:5432/restu";
    expect(() => parseEnv({ ...CORE, DATABASE_URL: owner })).toThrow("DATABASE_URL: harus memakai peran restu_app");
  });

  it("menerima nama peran berakhiran kode proyek, seperti di pooler Supabase", () => {
    const pooled = "postgres://restu_app.abcdefgh:sandi-uji@pooler.example.com:6543/postgres";
    expect(parseEnv({ ...CORE, DATABASE_URL: pooled }).values.DATABASE_URL).toBe(pooled);
  });

  it("menolak alamat http selain localhost, karena cookie sesi harus lewat https", () => {
    expect(() => parseEnv({ ...CORE, APP_URL: "http://restu.example.com" })).toThrow("APP_URL: harus https");
  });
});

it("tidak pernah menampilkan nilai di pesan galat", () => {
  const bad = Object.fromEntries(Object.keys(CORE).map((name) => [name, "nilai-bocor"]));
  let message = "";
  try {
    parseEnv({ ...bad, LLM_MODE: "nilai-bocor", DEMO_SANDBOX_TTL_HOURS: "nilai-bocor" });
  } catch (error) {
    message = String(error);
  }
  expect(message).toContain("SESSION_SECRET");
  expect(message).toContain("DEMO_SANDBOX_TTL_HOURS");
  expect(message).not.toContain("nilai-bocor");
});

describe("penyedia luar", () => {
  it("jalan dengan simulasi tanpa kunci apa pun", () => {
    const { values, warnings } = parseEnv(CORE);
    expect(values).toMatchObject({ LLM_MODE: "fake", PAYMENT_PROVIDER: "mock", SHIPPING_PROVIDER: "mock" });
    expect(warnings).toEqual([]);
  });

  it.each([
    ["LLM_MODE", "live", "GOOGLE_GENERATIVE_AI_API_KEY"],
    ["LLM_MODE", "live", "LLM_MODEL_AGENT"],
    ["LLM_MODE", "live", "LLM_DAILY_REQUEST_LIMITS"],
    ["PAYMENT_PROVIDER", "xendit", "XENDIT_SECRET_KEY"],
    ["PAYMENT_PROVIDER", "xendit", "XENDIT_WEBHOOK_TOKEN"],
    ["SHIPPING_PROVIDER", "biteship", "BITESHIP_API_KEY"],
    ["SHIPPING_PROVIDER", "biteship", "BITESHIP_WEBHOOK_SECRET"],
    ["FEATURE_TELEGRAM", "true", "TELEGRAM_BOT_TOKEN"],
    ["FEATURE_TELEGRAM", "true", "TELEGRAM_WEBHOOK_SECRET"],
    ["FEATURE_TELEGRAM", "true", "TELEGRAM_BOT_USERNAME"],
  ])("%s=%s mewajibkan %s", (variable, provider, key) => {
    expect(() => parseEnv({ ...CORE, [variable]: provider })).toThrow(key);
  });

  it("beralih ke simulasi dan memberi peringatan bila diizinkan", () => {
    const { values, warnings } = parseEnv({ ...CORE, PAYMENT_PROVIDER: "xendit", ALLOW_SIM_FALLBACK: "true" });
    expect(values.PAYMENT_PROVIDER).toBe("mock");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("XENDIT_SECRET_KEY");
  });

  it("tidak mengganti LLM nyata dengan LLM palsu secara diam-diam", () => {
    expect(() => parseEnv({ ...CORE, LLM_MODE: "live", ALLOW_SIM_FALLBACK: "true" })).toThrow(
      "GOOGLE_GENERATIVE_AI_API_KEY",
    );
  });
});

// Pengunjung demo bisa membuat kurir dipesan dan tagihan terbit, jadi kunci mode asli tidak boleh terpasang.
it.each([
  ["XENDIT_SECRET_KEY", "xnd_production_rahasia"],
  ["BITESHIP_API_KEY", "biteship_live.rahasia"],
])("menolak kunci mode asli di %s, walau penyedianya sedang tidak dipakai", (name, value) => {
  const read = () => parseEnv({ ...CORE, [name]: value });
  expect(read).toThrow(`${name}: harus kunci mode uji`);
  expect(read).not.toThrow("rahasia");
});

// Kunci uji yang bentuknya kelak berubah tidak boleh membuat aplikasinya gagal menyala sesudah kode dibekukan.
it("awalan kunci yang belum dikenal diterima", () => {
  expect(parseEnv({ ...CORE, BITESHIP_API_KEY: "biteship_uji.rahasia" }).values.BITESHIP_API_KEY).toBe("biteship_uji.rahasia");
});

describe("Biteship", () => {
  const ready = { ...CORE, SHIPPING_PROVIDER: "biteship", BITESHIP_API_KEY: "biteship_test.uji", BITESHIP_WEBHOOK_SECRET: "biteship-".padEnd(32, "x") };

  it("menanyakan kurir reguler di Jawa Barat bila daftarnya tidak diisi", () => {
    expect(parseEnv(ready).values).toMatchObject({
      SHIPPING_PROVIDER: "biteship",
      SHIPPING_COURIERS: ["jne", "sicepat", "jnt", "anteraja"],
      BITESHIP_WEBHOOK_HEADER: "x-restu-biteship",
    });
  });

  it("membaca daftar kurir buatan sendiri", () => {
    expect(parseEnv({ ...ready, SHIPPING_COURIERS: " jne, dash_express ," }).values.SHIPPING_COURIERS).toEqual(["jne", "dash_express"]);
  });

  it.each(["JNE", "jne;tiki", "j&t", ","])("menolak daftar kurir yang salah tulis: %s", (couriers) => {
    expect(() => parseEnv({ ...ready, SHIPPING_COURIERS: couriers })).toThrow("SHIPPING_COURIERS: tulis kode kurirnya");
  });

  it("menolak nama header yang tidak sah, karena kabarnya tidak akan pernah terbaca", () => {
    expect(() => parseEnv({ ...ready, BITESHIP_WEBHOOK_HEADER: "kunci restu" })).toThrow("BITESHIP_WEBHOOK_HEADER: hanya huruf");
  });

  it("menolak rahasia webhook yang mudah ditebak", () => {
    expect(() => parseEnv({ ...ready, BITESHIP_WEBHOOK_SECRET: "x".repeat(31) })).toThrow("BITESHIP_WEBHOOK_SECRET: minimal 32 byte");
  });
});

describe("Telegram", () => {
  const ready = {
    ...CORE,
    FEATURE_TELEGRAM: "true",
    TELEGRAM_BOT_TOKEN: "110201543:uji-token_bot",
    TELEGRAM_WEBHOOK_SECRET: "telegram-".padEnd(32, "x"),
    TELEGRAM_BOT_USERNAME: "@restu_uji_bot",
  };

  it("mati selama tidak dinyalakan, dan kuncinya tidak diminta", () => {
    expect(parseEnv(CORE)).toMatchObject({ values: { FEATURE_TELEGRAM: false }, warnings: [] });
  });

  it("nama botnya boleh ditulis dengan @, karena begitulah BotFather menampilkannya", () => {
    expect(parseEnv(ready).values).toMatchObject({ FEATURE_TELEGRAM: true, TELEGRAM_BOT_USERNAME: "restu_uji_bot" });
  });

  it("yang menyala tanpa kunci tidak dimatikan diam-diam", () => {
    expect(() => parseEnv({ ...CORE, FEATURE_TELEGRAM: "true", ALLOW_SIM_FALLBACK: "true" })).toThrow("wajib diisi karena FEATURE_TELEGRAM=true");
  });

  // Tokennya menjadi bagian alamat yang dipanggil, jadi tidak boleh bisa membelokkannya.
  it.each(["110201543:uji/../lain", "110201543:uji?x=1", "110201543:uji lain", "bot#1"])("menolak token yang salah salin: %s", (token) => {
    const read = () => parseEnv({ ...ready, TELEGRAM_BOT_TOKEN: token });
    expect(read).toThrow("TELEGRAM_BOT_TOKEN: salin persis dari BotFather");
    expect(read).not.toThrow(token);
  });

  it.each([["terlalu pendek", "x".repeat(31)], ["terlalu panjang", "x".repeat(257)], ["memuat huruf yang ditolak Telegram", "x".repeat(32) + "!"]])("menolak rahasia webhook yang %s", (_case, secret) => {
    expect(() => parseEnv({ ...ready, TELEGRAM_WEBHOOK_SECRET: secret })).toThrow("TELEGRAM_WEBHOOK_SECRET: 32 sampai 256 huruf");
  });

  it.each(["https://t.me/restu_uji_bot", "bot", "restu uji bot"])("menolak yang bukan nama bot: %s", (username) => {
    expect(() => parseEnv({ ...ready, TELEGRAM_BOT_USERNAME: username })).toThrow("TELEGRAM_BOT_USERNAME: tulis nama penggunanya saja");
  });
});

describe("model AI", () => {
  const live = {
    ...CORE,
    LLM_MODE: "live",
    GOOGLE_GENERATIVE_AI_API_KEY: "kunci-uji",
    LLM_MODEL_AGENT: "model-a",
    LLM_FALLBACK_CHAIN: "model-b, model-c",
    LLM_DAILY_REQUEST_LIMITS: "model-a=20, model-b=500,model-c=0",
  };

  it("membaca rantai cadangan dan jatah tiap model", () => {
    expect(parseEnv(live).values).toMatchObject({
      LLM_MODEL_AGENT: "model-a",
      LLM_FALLBACK_CHAIN: ["model-b", "model-c"],
      LLM_DAILY_REQUEST_LIMITS: { "model-a": 20, "model-b": 500, "model-c": 0 },
      LLM_THINKING_LEVEL: "minimal",
    });
  });

  it("menolak tingkat berpikir yang tidak dikenal Gemini", () => {
    expect(parseEnv({ ...live, LLM_THINKING_LEVEL: "low" }).values.LLM_THINKING_LEVEL).toBe("low");
    expect(() => parseEnv({ ...live, LLM_THINKING_LEVEL: "sedikit" })).toThrow("LLM_THINKING_LEVEL: pilih minimal, low, medium, atau high");
  });

  it("menolak model tanpa jatah, supaya kuota gratis tidak habis tanpa disadari", () => {
    expect(() => parseEnv({ ...live, LLM_FALLBACK_CHAIN: "model-baru" })).toThrow("LLM_DAILY_REQUEST_LIMITS: harus memuat");
    expect(() => parseEnv({ ...live, LLM_MODEL_VISION: "model-gambar" })).toThrow("LLM_DAILY_REQUEST_LIMITS: harus memuat");
  });

  it.each(["model-a", "model-a=", "model-a=banyak", "model-a=-1", "model-a=1.5", "=5"])("menolak jatah yang salah tulis: %s", (limits) => {
    expect(() => parseEnv({ ...live, LLM_DAILY_REQUEST_LIMITS: limits })).toThrow("LLM_DAILY_REQUEST_LIMITS: tulis seperti");
  });
});

describe("Kode Juri", () => {
  it("boleh kosong, tetapi tidak boleh pendek", () => {
    expect(parseEnv(CORE).values.DEMO_JUDGE_CODE).toBeUndefined();
    expect(parseEnv({ ...CORE, DEMO_JUDGE_CODE: "kopi-hujan" }).values.DEMO_JUDGE_CODE).toBe("kopi-hujan");
    expect(() => parseEnv({ ...CORE, DEMO_JUDGE_CODE: "juri-2027" })).toThrow("DEMO_JUDGE_CODE: minimal 10 karakter");
  });

  it("nama tim boleh kosong, dan yang terlalu panjang ditolak", () => {
    expect(parseEnv(CORE).values.TEAM_NAME).toBeUndefined();
    expect(() => parseEnv({ ...CORE, TEAM_NAME: "x".repeat(61) })).toThrow("TEAM_NAME: maksimal 60 huruf");
  });

  it("alamat video demo boleh kosong, tetapi harus https", () => {
    expect(parseEnv(CORE).values.DEMO_VIDEO_URL).toBeUndefined();
    expect(parseEnv({ ...CORE, DEMO_VIDEO_URL: "https://youtu.be/a1B2c3D4e5_" }).values.DEMO_VIDEO_URL).toBe("https://youtu.be/a1B2c3D4e5_");
    for (const url of ["youtu.be/a1B2c3D4e5_", "http://youtu.be/a1B2c3D4e5_", "javascript:alert(1)"]) {
      expect(() => parseEnv({ ...CORE, DEMO_VIDEO_URL: url }), url).toThrow("DEMO_VIDEO_URL: harus alamat lengkap yang diawali https://");
    }
  });

  it("cadangannya seperempat jatah AI, dan bisa diatur dari 0 sampai 100 persen", () => {
    expect(parseEnv(CORE).values.LLM_JUDGE_RESERVE_PCT).toBe(25);
    expect(parseEnv({ ...CORE, LLM_JUDGE_RESERVE_PCT: "0" }).values.LLM_JUDGE_RESERVE_PCT).toBe(0);
    for (const pct of ["-1", "101", "12.5"]) expect(() => parseEnv({ ...CORE, LLM_JUDGE_RESERVE_PCT: pct })).toThrow("LLM_JUDGE_RESERVE_PCT");
  });
});

// Tabel di README dibaca juri, dan variabel baru mudah terlupa di sana.
it("setiap variabel ada di .env.example dan diterangkan di README", () => {
  const listed = [...readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm)].map(([, name = ""]) => name);
  const [table = ""] = (readFileSync("README.md", "utf8").split("## Environment Variables")[1] ?? "").split("\n## ");
  const explained = [...table.matchAll(/`([A-Z_]+)`/g)].map(([, name = ""]) => name);

  expect(listed.length).toBeGreaterThan(40);
  expect(listed.filter((name) => !explained.includes(name))).toEqual([]);
  expect(Object.keys(parseEnv(CORE).values).filter((name) => !listed.includes(name))).toEqual([]);
});

it("jeda tiap langkah naskah boleh nol, tetapi tidak negatif", () => {
  expect(parseEnv({ ...CORE, LLM_FAKE_TURN_MS: "0" }).values.LLM_FAKE_TURN_MS).toBe(0);
  expect(() => parseEnv({ ...CORE, LLM_FAKE_TURN_MS: "-1" })).toThrow("LLM_FAKE_TURN_MS: tidak boleh negatif");
});

it("memberi nilai bawaan untuk naskah, toko demo, dan pesanan", () => {
  expect(parseEnv(CORE).values).toMatchObject({
    LLM_FAKE_TURN_MS: 600,
    DEMO_SANDBOX_TTL_HOURS: 24,
    DEMO_SANDBOX_PER_IP_PER_HOUR: 5,
    INVOICE_TTL_HOURS: 96,
    DRAFT_TTL_HOURS: 2,
    SIM_MESSAGES_PER_MINUTE: 10,
    SIM_MESSAGES_PER_DAY: 20,
    SIM_MESSAGES_PER_IP_PER_DAY: 40,
    OWNER_ACTIONS_PER_HOUR: 200,
  });
});
