import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/integrations/errors";
import { answerPress, editMessage, readBot, readWebhook, registerWebhook, sendMessage } from "@/integrations/telegram/client";
import { readUpdate } from "@/integrations/telegram/update";
import { answerWith, networkError, timeout, type Reply } from "./penyedia-tiruan";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
const TOKEN = "110201543:uji-rahasia";
const SECRET = "rahasia-webhook-khusus-tes-telegram";
vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", SECRET);

const API = `https://api.telegram.org/bot${TOKEN}`;
const failure = (kind: string, code: string) => expect.objectContaining({ provider: "telegram", kind, code });
const refused = (code: number): Reply => [code, { ok: false, error_code: code, description: `Jl. Contoh No. 7: ${TOKEN}` }];
const done = (result: unknown = true): Reply => [200, { ok: true, result }];
const CHAT = 5_100_000_001; // Id Telegram bisa lebih besar dari 32 bit.

describe("mengirim dan menyunting pesan", () => {
  const message = { chatId: CHAT, text: "Beri diskon 20%?" };
  const buttons = [[{ text: "Setujui", data: "setuju:abc" }, { text: "Tolak", data: "tolak:def" }], [{ text: "Buka di Restu", url: "https://restu.example.com/restu" }]];
  const keyboard = {
    inline_keyboard: [
      [{ text: "Setujui", callback_data: "setuju:abc" }, { text: "Tolak", callback_data: "tolak:def" }],
      [{ text: "Buka di Restu", url: "https://restu.example.com/restu" }],
    ],
  };

  it("mengirim teks biasa beserta tombolnya, dan mengembalikan nomor pesannya", async () => {
    const sent = answerWith(done({ message_id: 71, chat: { id: CHAT, type: "private" }, date: 1 }));
    expect(await sendMessage({ ...message, buttons })).toBe(71);
    expect(sent).toEqual([
      {
        method: "POST",
        url: `${API}/sendMessage`,
        headers: { accept: "application/json", "content-type": "application/json" },
        body: { chat_id: CHAT, text: "Beri diskon 20%?", link_preview_options: { is_disabled: true }, reply_markup: keyboard },
      },
    ]);
  });

  it("tanpa tombol berarti tombol lamanya dihapus", async () => {
    const sent = answerWith(done());
    await editMessage({ ...message, messageId: 71 });
    expect(sent[0]).toMatchObject({ url: `${API}/editMessageText`, body: { chat_id: CHAT, message_id: 71, text: "Beri diskon 20%?", reply_markup: { inline_keyboard: [] } } });
  });

  // Jawaban yang hilang bisa berarti pesannya sudah sampai. Mengirimnya lagi membuat pemilik menerima dua kartu.
  it.each<[string, Reply, string, string]>([
    ["habis waktu", timeout(), "uncertain", "TIMEOUT"],
    ["galat 502", [502, "<html>"], "uncertain", "HTTP_502"],
    ["tidak tersambung", networkError("ECONNREFUSED"), "unavailable", "ECONNREFUSED"],
    ["terlalu sering", [429, { ok: false, error_code: 429, parameters: { retry_after: 30 } }], "unavailable", "429"],
    ["tokennya salah", refused(401), "unavailable", "401"],
    ["botnya diblokir", refused(403), "rejected", "403"],
    ["chatnya tidak ada", refused(400), "rejected", "400"],
  ])("pengiriman tidak pernah diulang di sini: %s", async (_case, reply, kind, code) => {
    const sent = answerWith(reply, done({ message_id: 72 }));
    await expect(sendMessage({ ...message, buttons })).rejects.toEqual(failure(kind, code));
    expect(sent).toHaveLength(1);
  });

  it("penyuntingan dan jawaban tombol boleh diulang", async () => {
    const edited = answerWith(timeout(), done());
    await editMessage({ ...message, messageId: 71 });
    expect(edited).toHaveLength(2);
    const answered = answerWith([502, {}], done());
    await answerPress({ pressId: "q-1", text: "Direstui." });
    expect(answered).toHaveLength(2);
  });

  it("token dan isi jawabannya tidak pernah ikut ke galat", async () => {
    answerWith(refused(400));
    const error = await sendMessage({ ...message, buttons }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ProviderError);
    expect(String(error)).toBe("Error: telegram rejected: 400");
    expect(inspect(error, { showHidden: true, depth: 9 })).not.toMatch(/uji-rahasia|Jl\. Contoh|diskon/);
  });
});

describe("menjawab tombol yang ditekan", () => {
  it.each([
    ["kabar singkat", { pressId: "q-1", text: "Direstui." }, { callback_query_id: "q-1", text: "Direstui.", show_alert: false }],
    ["penolakan, yang harus ditutup sendiri oleh pembacanya", { pressId: "q-1", text: "Bukan kartumu.", isAlert: true }, { callback_query_id: "q-1", text: "Bukan kartumu.", show_alert: true }],
    ["kalimat yang melebihi 200 huruf", { pressId: "q-1", text: "a".repeat(201) }, { callback_query_id: "q-1", text: `${"a".repeat(199)}…`, show_alert: false }],
  ])("%s", async (_case, answer, body) => {
    const sent = answerWith(done());
    await answerPress(answer);
    expect(sent[0]).toMatchObject({ url: `${API}/answerCallbackQuery`, body });
  });
});

describe("mendaftarkan webhook", () => {
  it("meminta hanya pesan dan tombol, dan menitipkan rahasianya", async () => {
    const sent = answerWith(done());
    await registerWebhook("https://restu.example.com/api/webhooks/telegram");
    expect(sent[0]).toMatchObject({
      url: `${API}/setWebhook`,
      body: { url: "https://restu.example.com/api/webhooks/telegram", secret_token: SECRET, allowed_updates: ["message", "callback_query"] },
    });
  });

  it("membaca nama bot dan keadaan webhooknya", async () => {
    answerWith(done({ id: 1, is_bot: true, first_name: "Restu", username: "restu_uji_bot" }));
    expect(await readBot()).toEqual({ username: "restu_uji_bot" });
    answerWith(done({ url: "", has_custom_certificate: false, pending_update_count: 0 }));
    expect(await readWebhook()).toEqual({ url: "", waiting: 0, lastProblem: null });
    answerWith(done({ url: "https://a", has_custom_certificate: false, pending_update_count: 3, last_error_date: 1_798_188_120, last_error_message: "Wrong response from the webhook: 401 Unauthorized" }));
    expect(await readWebhook()).toEqual({
      url: "https://a",
      waiting: 3,
      lastProblem: { at: new Date("2026-12-25T08:42:00Z"), text: "Wrong response from the webhook: 401 Unauthorized" },
    });
  });
});

describe("membaca kabar dari Telegram", () => {
  const from = { id: CHAT, is_bot: false, first_name: "Rina", last_name: "Safitri", username: "rina" };
  const chat = { id: CHAT, type: "private", first_name: "Rina" };
  const read = (update: object) => readUpdate(JSON.stringify({ update_id: 9, ...update }));

  it("pesan di chat pribadi", () => {
    expect(read({ message: { message_id: 5, date: 1, from, chat, text: "/start abc", entities: [] } })).toEqual({ kind: "message", chatId: CHAT, userId: CHAT, name: "Rina Safitri", text: "/start abc" });
    expect(read({ message: { message_id: 5, date: 1, from: { ...from, last_name: undefined }, chat, sticker: {} } })).toMatchObject({ name: "Rina", text: "" });
  });

  it("tombol yang ditekan, juga di pesan yang isinya tidak bisa dibuka lagi", () => {
    const press = { id: "q-1", from, chat_instance: "1", data: "setuju:abc" };
    const expected = { kind: "press", pressId: "q-1", userId: CHAT, message: { chatId: CHAT, messageId: 71 }, data: "setuju:abc" };
    expect(read({ callback_query: { ...press, message: { message_id: 71, date: 0, chat } } })).toEqual(expected);
    // Bentuk ini hanya bisa terjadi bila callback_query_mode botnya diubah. Penekannya tetap harus dijawab.
    expect(read({ callback_query: { ...press, data: undefined, inline_message_id: "x" } })).toEqual({ ...expected, message: null, data: "" });
  });

  it.each([
    ["pesan di grup", JSON.stringify({ update_id: 9, message: { message_id: 5, from, chat: { id: -100, type: "group" }, text: "/start abc" } })],
    ["pesan tanpa pengirim", JSON.stringify({ update_id: 9, message: { message_id: 5, chat, text: "/start abc" } })],
    ["pesan yang disunting", JSON.stringify({ update_id: 9, edited_message: { message_id: 5, from, chat, text: "/start abc" } })],
    ["nomor yang bukan bilangan bulat", JSON.stringify({ update_id: 9, message: { from: { ...from, id: 1.5 }, chat, text: "a" } })],
    ["badan kosong", ""],
    ["bukan JSON", "<html>"],
    ["JSON lain", "[]"],
  ])("%s dilewati", (_case, body) => {
    expect(readUpdate(body)).toBeNull();
  });
});
