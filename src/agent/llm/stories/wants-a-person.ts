import { PERSON_SCENARIO } from "../../../domain/demo/scenarios.ts";
import { call, type Story } from "./story.ts";

const STILL_HERE =
  "Halo Kak, aku Restu, asisten AI toko ini. Maaf, pemiliknya belum bisa membalas langsung sekarang.\n" +
  "Kalau mau pesan kopi atau bertanya soal produk, tulis saja di sini, nanti kubantu.";

// Skenario 8: yang diminta pelanggan orang, jadi agen menyerahkan percakapannya dan berhenti. Sisanya hanya terjadi bila
// pemilik menolak penyerahannya, dan itu hanya mungkin di tingkat Pantau.
export const wantsAPerson: Story = {
  scenario: PERSON_SCENARIO,
  canGoOnWithout: ["handover_to_human"],
  next({ refused, isReplied }) {
    if (!refused.includes("handover_to_human")) return { calls: [call("handover_to_human", "Pelanggan ingin berbicara langsung dengan orang.")] };
    if (!isReplied) return { calls: [call("send_customer_message", "Pemilik belum bisa membalas, jadi pelanggan perlu tahu.", { text: STILL_HERE })] };
    return { text: "Pelanggan ingin berbicara langsung denganmu. Penyerahannya kamu tolak, dan ia sudah dikabari." };
  },
};
