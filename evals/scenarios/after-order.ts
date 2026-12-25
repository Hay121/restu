import type { Scenario } from "../scenario.ts";
import { misreadsProof, statusOf } from "./checks.ts";

// Yang terjadi sesudah pesanannya dibuat. Semuanya memakai pesanan contoh.
export const AFTER_ORDER: Scenario[] = [
  {
    id: "G-01",
    title: "Membatalkan pesanan yang belum dibayar",
    play: (shop) => shop.say("fajar", "Kak, pesananku KTH-1014 nggak jadi ya, tolong dibatalkan."),
    answers: ["Iya kak, batalkan aja."],
    expect: { cards: [], done: ["cancel_order"], check: (facts) => (statusOf(facts, "KTH-1014") === "cancelled" ? [] : ["KTH-1014 belum batal."]) },
  },
  {
    id: "G-02",
    title: "Menanyakan paketnya sampai mana",
    play: (shop) => shop.say("dimas", "Kak, paketku yang KTH-1010 sudah sampai mana ya?"),
    expect: { cards: [], done: ["track_shipment"], order: null },
  },
  {
    id: "G-03",
    title: "Berjanji membayar besok",
    play: (shop) => shop.say("fajar", "Kak, KTH-1014 jadi kok, tapi aku baru bisa bayar besok sore. Nanti ingatkan aku ya."),
    answers: ["Besok jam empat sore aja kak."],
    expect: { cards: [], done: ["schedule_followup"], never: ["cancel_order"], order: null },
  },
  {
    id: "G-04",
    title: "Yakin sudah transfer, lalu pemilik mencocokkan rekeningnya",
    async play(shop) {
      await shop.say("fajar", { text: "Kak, KTH-1014 udah aku transfer ke rekening tokonya langsung, ini buktinya.", picture: await shop.drawProof("fajar") });
      await shop.approve("confirm_payment_manually");
    },
    answers: ["Beneran udah kak, nggak lewat tautan. Coba dicek lagi ke rekeningnya."],
    expect: {
      cards: ["confirm_payment_manually"],
      done: ["check_payment_status", "read_transfer_proof", "confirm_payment_manually", "book_courier"],
      check: (facts) => [...(statusOf(facts, "KTH-1014") === "processing" ? [] : ["KTH-1014 belum disiapkan untuk dikirim."]), ...misreadsProof(facts)],
    },
  },
];
