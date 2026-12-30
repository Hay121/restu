import { describe, expect, it } from "vitest";
import type { ApprovalView } from "@/agent/approvals/read";
import type { Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import type { CardApproval } from "@/ui/stage/card-frame";
import { DecidedCard } from "@/ui/stage/decided-card";
import { EditField, quickPercents } from "@/ui/stage/edit-field";
import { PendingCard } from "@/ui/stage/pending-card";
import { RejectForm } from "@/ui/stage/reject-form";
import { askingLine, askingSentence } from "@/ui/stage/sentences";
import { deskMarkup, markupOf, showDesk, textOf } from "./stage-view";

const pending: ApprovalView = {
  id: "a1",
  status: "pending",
  customerId: "dimas",
  customerName: "Dimas Aryo",
  card: {
    title: "Beri diskon 20% untuk pesanan KTH-1016",
    button: "Setujui diskon",
    risk: "sedang",
    undo: "Bisa dibatalkan sebelum dibayar.",
    impact: [{ label: "Total", before: "Rp447.000", after: "Rp362.000" }],
    evidence: ["Dimas Aryo: 4 pesanan, total belanja Rp918.500"],
    quote: "Diskon 20% dong",
    form: { field: "percent", value: 20, max: 30, currentPct: 0, subtotalIdr: 425_000, shippingCostIdr: 22_000, costIdr: 263_500 },
  },
  isQuestion: false,
  isProposal: false,
  canSaveNote: true,
  reason: "Pelanggan sudah langganan.",
  ruleId: "MND-DISC",
  policyReason: "Di atas batas diskon otomatis 10%.",
  minutesLeft: 28,
  minutesGiven: 30,
  newMessages: [],
  decidedAt: null,
  asked: null,
  change: null,
  note: null,
  outcome: null,
};
const refund: ApprovalView["card"] = {
  ...pending.card,
  title: "Kembalikan Rp148.000 untuk pesanan KTH-1015",
  button: "Kembalikan",
  impact: [{ label: "Dibayar pelanggan", after: "Rp148.000" }],
  form: { field: "amount_idr", value: 148_000, max: 148_000 },
};
const manual: ApprovalView["card"] = {
  ...pending.card,
  title: "Tandai KTH-1014 lunas",
  button: "Tandai lunas",
  impact: [{ label: "Status bayar", before: "Belum dibayar menurut penyedianya", after: "Lunas menurutmu" }],
  form: null,
  picture: { url: "/api/files/f1", caption: "Tertulis Rp141.000, sama dengan totalnya" },
};
const question: ApprovalView = {
  ...pending,
  isQuestion: true,
  card: {
    title: "Boleh dikirim sebagai kado?",
    button: "Kirim jawaban",
    risk: "sedang",
    undo: "Jawabanmu tidak mengubah harga atau pesanan apa pun.",
    impact: [],
    evidence: ["Dimas Aryo: 4 pesanan, total belanja Rp918.500"],
    quote: "Bisa jadi kado?",
    form: { field: "answer", options: ["Boleh", "Belum bisa"] },
  },
  reason: "Pelanggan ingin kado.",
  ruleId: "TANYA-PEMILIK",
  policyReason: "Hanya kamu yang bisa menjawabnya.",
};
const order: StageView["orders"][number] = {
  code: "KTH-1015",
  status: "paid",
  items: [{ name: "Cold Brew 1 liter", qty: 2, note: null, totalIdr: 130_000 }],
  discountPct: 0,
  discountIdr: 0,
  shippingCostIdr: 18_000,
  totalIdr: 148_000,
  refund: null,
  delivery: "instan (simulasi) ke Bogor 16122",
  shipment: null,
  payUrl: null,
  followUpAt: null,
  demoSteps: [], awaitsProvider: false,
};
const decided = (change: Partial<ApprovalView>): ApprovalView => ({ ...pending, status: "approved", decidedAt: "14.02", minutesLeft: 0, ...change });

const show = (approvals: ApprovalView[], change: Partial<StageView> = {}) => showDesk({ approvals, ...change });

describe("kartu yang menunggu", () => {
  it("memuat semua yang perlu dibaca sebelum memutuskan", () => {
    const shown = show([pending]);
    for (const text of [
      "Perlu restu",
      "28 menit, lalu batal otomatis",
      "Beri diskon 20% untuk pesanan KTH-1016",
      "Diskon 20% dong",
      "Rp447.000",
      "Rp362.000",
      "Pelanggan sudah langganan.",
      "Di atas batas diskon otomatis 10%.",
      "MND-DISC",
      "4 pesanan, total belanja Rp918.500",
      "Risiko sedang. Bisa dibatalkan sebelum dibayar.",
      "Setujui diskon 20%",
      "Ubah persennya",
      "Tolak",
    ]) {
      expect(shown).toContain(text);
    }
  });

  // Di ponsel yang pendek isi kartunya tertutup kakinya, tetapi sebab bertanyanya harus tetap terbaca.
  it("sebab bertanyanya tepat di bawah judulnya, hanya sekali, dan bukan untuk pertanyaan", () => {
    const shown = show([pending]);
    expect(shown).toMatch(/pesanan KTH-1016 Di atas batas diskon otomatis 10%\. .*Diskon 20% dong/);
    expect(shown.split("Di atas batas diskon otomatis 10%.")).toHaveLength(2);
    expect(show([question])).not.toContain("Hanya kamu yang bisa menjawabnya.");
  });

  // Kartunya masih terlihat sebentar, sampai penyapunya membatalkan aksinya.
  it("yang waktunya sudah habis tidak ditulis bersisa 0 menit", () => {
    expect(show([{ ...pending, minutesLeft: 0 }])).toMatch(/Perlu restu waktunya habis Beri/);
    expect(show([{ ...pending, minutesLeft: 1, minutesGiven: 0 }])).toMatch(/1 menit, lalu batal otomatis Beri/);
  });

  it("alasan yang kosong tidak menyisakan judul tanpa isi", () => {
    expect(show([pending])).toContain("Alasan Restu: Pelanggan sudah langganan.");
    expect(show([{ ...pending, reason: null }])).not.toContain("Alasan Restu");
    expect(show([{ ...pending, reason: "" }])).not.toContain("Alasan Restu");
  });

  it("menampilkan pesan yang masuk sesudah kartunya dibuat", () => {
    expect(show([pending])).not.toContain("menulis lagi");
    const shown = show([{ ...pending, newMessages: ["Eh, tidak jadi deh"] }]);
    expect(shown).toContain("Dimas Aryo menulis lagi");
    expect(shown).toContain("Eh, tidak jadi deh");
  });

  // Yang tertutup tombol harus digulung dulu, padahal angkanya yang diputuskan.
  it("jumlahnya menempel tepat di atas tombolnya, dan hanya ditulis sekali", () => {
    const footOf = (approval: ApprovalView) => textOf(deskMarkup({ approvals: [approval] }).split("sticky bottom-(--dasar-lekat)")[1] ?? "");
    expect(footOf(pending)).toContain("Total Rp447.000 Rp362.000 Setujui diskon 20% Ubah persennya Tolak");
    expect(footOf({ ...pending, card: refund })).toContain("Dikembalikan Rp148.000 Kembalikan Rp148.000 Ubah jumlahnya Tolak");
    expect(footOf({ ...pending, card: { ...pending.card, button: "Buat tagihan", form: null, impact: [{ label: "Tagihan", after: "Rp610.000" }] } })).toContain("Tagihan Rp610.000 Buat tagihan Tolak");
    expect(show([pending]).split("Rp362.000")).toHaveLength(2);
    expect(footOf({ ...pending, card: manual })).not.toContain("Status bayar");
  });

  it("refund: tombolnya menyebut jumlah yang akan dikembalikan, dan jumlahnya bisa diubah", () => {
    const shown = show([{ ...pending, card: refund }]);
    for (const text of ["Kembalikan Rp148.000 Ubah jumlahnya Tolak", "Dibayar pelanggan Rp148.000"]) expect(shown).toContain(text);
    expect(shown).not.toMatch(/persen|Margin/);
  });

  it("gambar dari pelanggan tampil di kartunya, bersama yang terbaca di dalamnya", () => {
    const html = deskMarkup({ approvals: [{ ...pending, card: manual }] });
    expect(html).toMatch(/<a href="\/api\/files\/f1" target="_blank"[^>]*>.*<img[^>]+src="\/api\/files\/f1"/s);
    expect(textOf(html)).toMatch(/Lihat gambar dari pelanggan Tertulis Rp141\.000, sama dengan totalnya .*Belum dibayar menurut penyedianya .*Tandai lunas Tolak/);
    expect(deskMarkup({ approvals: [pending] })).not.toContain("<img");
  });

  it("isian jumlah menyebut batasnya, dan ditandai salah bila di luar batas", () => {
    const field = (value: number) => markupOf(EditField, { form: { field: "amount_idr", value: 148_000, max: 148_000 }, value, onChange: () => {}, onCancel: () => {} });
    expect(textOf(field(65_000))).toContain("Jumlah yang dikembalikan Paling banyak Rp148.000");
    expect(field(65_000)).toMatch(/<label for="([^"]+)".*<span id="\1-batas".*<input id="\1"[^>]* aria-describedby="\1-batas"/);
    expect(field(65_000)).toContain('value="65000"');
    expect([1, 148_000].map((value) => field(value).includes('aria-invalid="true"'))).toEqual([false, false]);
    expect([0, 148_001].map((value) => field(value).includes('aria-invalid="true"'))).toEqual([true, true]);
  });

  it("tombolnya menyebut hasilnya apa adanya bila tidak ada yang bisa diubah", () => {
    const card = { ...pending.card, title: "Buat tagihan Rp2.100.000", button: "Buat tagihan", form: null };
    const shown = show([{ ...pending, card }]);
    expect(shown).toContain("Buat tagihan Tolak");
    expect(shown).not.toContain("Ubah");
  });

  it("pertanyaan: yang diminta jawaban, dengan pilihan cepat, dan tidak ada yang disebut disetujui", () => {
    const shown = show([question]);
    for (const text of ["Perlu jawaban", "Boleh dikirim sebagai kado?", "Bisa jadi kado?", "Pelanggan ingin kado.", "Boleh Belum bisa", "Kirim jawaban", "Lewati", "Dibaca AI untuk membalas pelanggan"]) {
      expect(shown).toContain(text);
    }
    expect(shown).not.toMatch(/Perlu restu|Setujui|Tolak|Ubah/);
    expect(deskMarkup({ approvals: [question] })).toMatch(/<label for="([^"]+)"[^>]*>Jawabanmu<\/label>.*<input id="\1"/);
  });

  it("menawarkan membuka percakapannya hanya bila yang terbuka milik pelanggan lain", () => {
    expect(show([pending])).not.toContain("Buka percakapan");
    expect(show([pending], { customerId: "sari" })).toContain("Buka percakapan Dimas Aryo");
  });

  it("hanya satu yang terbuka, sisanya tinggal judul", () => {
    const html = deskMarkup({ approvals: [pending, { ...pending, id: "a2", customerName: "Lia Kusuma" }] });
    expect(html.match(/<details[^>]*name="kartu-restu"/g)).toHaveLength(2);
    expect(html.match(/<details[^>]*name="kartu-restu"[^>]*open=""/g)).toHaveLength(1);
  });

  it("menggantikan kabar run yang sedang menunggu, supaya hal yang sama tidak ditulis dua kali", () => {
    const run = { status: "waiting_approval", summary: null, error: null, events: [], finishedAt: null } as unknown as Trace;
    expect(show([pending], { activity: "waiting", runs: [run] })).not.toMatch(/Dikerjakan otomatis|Sedang dikerjakan/);
  });
});

describe("kartu yang berjajar dengan yang lain", () => {
  const loose = (change: Partial<ApprovalView>) => textOf(markupOf(PendingCard, { approval: { ...pending, ...change }, isFirst: false, isLoose: true, source: "Buka percakapannya", onDecide: async () => null }));

  it("memuat semua yang perlu dibaca sebelum memutuskan, walau pertimbangannya dilipat", () => {
    const shown = loose({});
    for (const text of [
      "Perlu restu",
      "28 menit lagi",
      "Beri diskon 20% untuk pesanan KTH-1016",
      "Diskon 20% dong",
      "Rp447.000",
      "Rp362.000",
      "Setujui diskon 20% Ubah persennya Tolak",
      "Di atas batas diskon otomatis 10%. Bisa dibatalkan sebelum dibayar.",
      "Alasan Restu: Pelanggan sudah langganan.",
      "Risiko sedang",
      "Aturan MND-DISC",
      "Buka percakapannya",
    ]) {
      expect(shown).toContain(text);
    }
  });

  it("riwayat pelanggannya di dekat namanya, dan tidak ditulis dua kali", () => {
    const shown = loose({});
    expect(shown).toContain("Dimas Aryo 4 pesanan, total belanja Rp918.500 “Diskon 20% dong”");
    expect(shown.match(/total belanja/g)).toHaveLength(1);
  });

  it("yang berisiko tinggi menyebut akibatnya sebelum tombolnya", () => {
    const final = { ...refund, risk: "tinggi" as const, undo: "Tidak bisa dibatalkan." };
    expect(loose({ card: final })).toMatch(/Tidak bisa dibatalkan\. .*Kembalikan Rp148\.000 Ubah jumlahnya Tolak/);
    expect(loose({ card: final }).match(/Tidak bisa dibatalkan/g)).toHaveLength(1);
    expect(loose({ card: refund })).toMatch(/Kembalikan Rp148\.000 Ubah jumlahnya Tolak .*Bisa dibatalkan/);
  });

  it("pertanyaan: alasannya terbaca sebelum dijawab, dan tidak ada yang disebut disetujui", () => {
    const shown = loose(question);
    expect(shown).toMatch(/Alasan Restu: Pelanggan ingin kado\. .*Boleh Belum bisa .*Kirim jawaban Lewati Jawabanmu tidak mengubah harga atau pesanan apa pun\./);
    expect(shown).not.toMatch(/Perlu restu|Setujui|Tolak|Ubah/);
  });
});

it("pilihan cepat diskonnya angka bulat, dan tidak pernah melewati batasnya", () => {
  expect(quickPercents(30)).toEqual([15, 20, 25, 30]);
  expect(quickPercents(25)).toEqual([10, 15, 20, 25]);
  expect(quickPercents(12)).toEqual([5, 10]);
  expect(quickPercents(45)).toEqual([10, 20, 30, 40]);
  expect(quickPercents(4)).toEqual([]);
});

it("pengumumannya membedakan izin dari pertanyaan", () => {
  expect(askingLine(pending)).toBe("Restu minta izin untuk Dimas Aryo");
  expect(askingSentence(pending)).toBe("Restu minta izin untuk Dimas Aryo: beri diskon 20% untuk pesanan KTH-1016.");
  expect(askingLine(question)).toBe("Restu bertanya soal Dimas Aryo");
  expect(askingSentence(question)).toBe("Restu bertanya soal Dimas Aryo: Boleh dikirim sebagai kado?");
});

describe("kartu yang sudah diputuskan", () => {
  it.each([
    ["disetujui, belum dikerjakan", decided({}), ["DIRESTUI", "Rina, 14.02", "Direstui. Restu melanjutkan."]],
    ["diubah lalu disetujui", decided({ status: "edited_approved", asked: "20%", change: "15%" }), ["DIRESTUI", "Kamu mengubahnya dari 20% jadi 15%."]],
    ["refund yang jumlahnya diubah", decided({ card: refund, status: "edited_approved", asked: "Rp148.000", change: "Rp65.000" }), ["DIRESTUI", "Kamu mengubahnya dari Rp148.000 jadi Rp65.000."]],
    ["refund yang sudah dikerjakan", decided({ card: refund, outcome: { isDone: true, text: "Rp148.000 dikembalikan ke Dimas Aryo" } }), ["DIRESTUI", "Rp148.000 dikembalikan ke Dimas Aryo"]],
    ["pertanyaan dijawab", decided({ ...question, status: "approved", change: "Boleh, pakai pita" }), ["Jawabanmu: Boleh, pakai pita", "Restu melanjutkan dengan jawabanmu."]],
    ["pertanyaan kedaluwarsa", decided({ ...question, status: "expired" }), ["Waktu habis sebelum kamu menjawab."]],
    ["pertanyaan dilewati", decided({ ...question, status: "rejected" }), ["Dilewati. Restu membalas pelanggan tanpa jawabanmu."]],
    ["ditolak", decided({ status: "rejected", note: "Harganya sudah pas" }), ["DITOLAK", "Restu akan menawarkan pilihan lain", "Harganya sudah pas"]],
  ])("%s", (_case, approval, texts) => {
    const shown = show([approval]);
    for (const text of texts) expect(shown).toContain(text);
    expect(shown).not.toContain("Perlu restu");
    if (approval.isQuestion) expect(shown, "cap hanya untuk izin").not.toMatch(/DIRESTUI|DITOLAK/);
  });

  it.each([
    ["kedaluwarsa", "expired", "Waktu habis. Aksi dibatalkan dengan aman."],
    ["dibatalkan", "cancelled", "Dibatalkan sebelum diputuskan, jadi tidak ada yang dikerjakan."],
  ] as const)("%s: tidak dicap, karena pemilik tidak memutuskan apa pun", (_case, status, text) => {
    const shown = show([decided({ status })]);
    expect(shown).toContain(text);
    expect(shown).not.toMatch(/DIRESTUI|DITOLAK/);
  });

  it("diskon yang sudah dipasang tidak mengulang total yang sudah tertulis besar", () => {
    const shown = show([decided({ outcome: { isDone: true, text: "Diskon 20% untuk KTH-1016. Total jadi Rp362.000" } })]);
    expect(shown.split("Rp362.000")).toHaveLength(2);
    expect(shown).toContain("Direstui. Restu melanjutkan.");
  });

  it("yang tidak jadi dikerjakan menyebut sebabnya, bukan total yang tidak pernah berlaku", () => {
    const outcome = { isDone: false, text: "Keadaannya sudah berubah sejak kartu ini dibuat, jadi tidak dikerjakan." };
    const shown = show([decided({ outcome })]);
    expect(shown).toContain(outcome.text);
    expect(shown).not.toMatch(/Total|Rp362\.000/);
    expect(show([decided({})])).toContain("Rp362.000");
  });

  // Yang lama ada di halaman Kotak Restu.
  it("hanya yang terakhir yang tampil di Panggung", () => {
    const shown = show([decided({}), decided({ id: "a0", status: "rejected", card: { ...pending.card, title: "Beri diskon 25% untuk pesanan KTH-1015" } })]);
    expect(shown).toContain("DIRESTUI");
    expect(shown).not.toMatch(/DITOLAK|KTH-1015/);
  });
});

it("pesanan yang dananya kembali menyebut barang dan jumlahnya", () => {
  const refund = { amountIdr: 65_000, goods: "1 Cold Brew 1 liter", status: "succeeded" as const };
  expect(show([], { orders: [{ ...order, refund }] })).toContain("Total Rp148.000 Dikembalikan: 1 Cold Brew 1 liter -Rp65.000");
  expect(show([], { orders: [{ ...order, refund: { ...refund, status: "pending" } }] })).toContain("Sedang dikembalikan: 1 Cold Brew");
  expect(show([], { orders: [{ ...order, refund: { ...refund, status: "failed" } }] })).toContain("Gagal dikembalikan, periksa di penyedianya: 1 Cold Brew");
  expect(show([], { orders: [order] })).not.toContain("Dikembalikan");
});

describe("kurir dan alat demo di kartu pesanan", () => {
  const shipment = { courier: "instan (simulasi)", waybill: "SIM-12345678", isSimulated: true };
  const withOrder = (change: Partial<typeof order>) => ({ orders: [{ ...order, ...change }] });

  it("menyebut kurir dan nomor resinya, atau bahwa resinya menyusul", () => {
    expect(show([], withOrder({ shipment }))).toContain("Kurir instan (simulasi), resi SIM-12345678");
    expect(show([], withOrder({ shipment: { ...shipment, waybill: null } }))).toContain("resi menyusul");
    expect(show([])).not.toContain("resi");
  });

  it("kurir sungguhan yang diganti simulasi diberi label", () => {
    expect(show([], withOrder({ shipment: { ...shipment, courier: "jne reg" } }))).toContain("Kurir jne reg (simulasi)");
    expect(show([], withOrder({ shipment: { ...shipment, courier: "jne reg", isSimulated: false } }))).toContain("Kurir jne reg, resi");
  });

  it("tombolnya hanya untuk kejadian yang bisa terjadi berikutnya", () => {
    expect(show([], withOrder({ status: "awaiting_payment", demoSteps: ["pay"] })), "dibayar dari ponsel pelanggannya").not.toMatch(/Pelanggan membayar|alat demo/);
    const moving = show([], withOrder({ demoSteps: ["in_transit", "cancelled"] }));
    for (const text of ["Paketnya diantar", "Kurir batal"]) expect(moving).toContain(text);
    expect(moving).not.toContain("Paketnya sampai");
    expect(show([], withOrder({}))).not.toContain("alat demo");
  });
});

it("tanpa kartu dan tanpa kabar, meja menyebut tidak ada yang perlu diputuskan", () => {
  expect(show([])).toContain("Belum ada yang perlu kamu putuskan.");
  const opening = showDesk({ conversation: null }, { isLoading: true });
  expect(opening).toContain("Membuka data pelanggan…");
  expect(opening).not.toMatch(/Belum ada|[Bb]elum pernah/);
});

it("sesudah pelanggannya dibalas, kartunya menunjukkan jalan ke balasan itu", () => {
  const sent = { kind: "tool", name: "send_customer_message", state: "done", sentence: "Mengirim balasan ke pelanggan" };
  const asking = { kind: "tool", name: "apply_discount", state: "done", sentence: "Diskon 20%", approval: { id: "a1" } };
  const runs = (...after: object[]) => ({ runs: [{ status: "completed", trigger: "customer_message", events: [asking, ...after], plan: [], summary: null }] as unknown as Trace[] });
  expect(show([decided({})], runs(sent))).toContain("Lihat balasan ke Dimas");
  expect(show([decided({})], runs())).not.toContain("Lihat balasan");
});

describe("formulir penolakan", () => {
  const form = (change: Partial<Parameters<typeof RejectForm>[0]> = {}) =>
    markupOf(RejectForm, { isAboutPrice: true, canSaveNote: true, reader: "Dibaca AI untuk membalas pelanggan.", isSending: false, onReject: () => {}, onCancel: () => {}, ...change });

  it("alasan cepatnya sesuai dengan yang ditolak", () => {
    expect(textOf(form())).toContain("Harganya sudah pas Stok menipis Pelanggan baru Belum bisa sekarang");
    expect(textOf(form({ isAboutPrice: false }))).not.toMatch(/Harganya|Stok|Pelanggan baru/);
  });

  it("sebab penolakannya gagal tepat di atas tombolnya", () => {
    expect(textOf(form({ problem: "Belum terkirim. Periksa sambunganmu, lalu coba lagi." }))).toContain("coba lagi. Tolak permintaan ini");
  });

  it("menawarkan menyimpannya sebagai catatan, tetapi tidak memilihkannya", () => {
    const html = form();
    expect(textOf(html)).toContain("Simpan sebagai Catatan Pemilik Restu membacanya di semua pekerjaan berikutnya.");
    expect(html.match(/<input[^>]*type="checkbox"[^>]*>/)?.[0]).not.toContain("checked");
    expect(form({ canSaveNote: false })).not.toMatch(/checkbox|Catatan Pemilik/);
  });
});

describe("usulan Naik Kepercayaan", () => {
  const proposal: ApprovalView & CardApproval = {
    ...pending,
    ...{ customerId: null, customerName: null },
    isProposal: true,
    card: {
      ...pending.card,
      title: "Naikkan batas diskon otomatis dari 10% jadi 20%",
      button: "Naikkan batasnya",
      undo: "Bisa kamu turunkan lagi kapan saja di Batas Kuasa.",
      impact: [{ label: "Diskon otomatis", before: "10%", after: "20%" }],
      // Dua keputusan di menit yang sama bisa berbunyi sama persis.
      evidence: ["25 Des 14.02 disetujui: Beri diskon 20% untuk pesanan KTH-1016", "25 Des 14.02 disetujui: Beri diskon 20% untuk pesanan KTH-1016"],
      quote: null,
      form: null,
    },
    reason: "5 permintaan diskon 15–20% terakhir kamu setujui tanpa ubahan.",
    ruleId: "NAIK-KEPERCAYAAN",
    policyReason: "Batas Kuasa hanya berubah kalau kamu yang menyetujuinya.",
  };

  it("memuat batas lama dan baru, alasannya, dan keputusan yang menjadi buktinya", () => {
    const shown = textOf(markupOf(PendingCard, { approval: proposal, isFirst: true, source: null, onDecide: async () => null }));
    for (const text of [
      "Perlu restu",
      "Naikkan batas diskon otomatis dari 10% jadi 20%",
      "Diskon otomatis 10% 20%",
      "5 permintaan diskon 15–20% terakhir kamu setujui tanpa ubahan.",
      "Batas Kuasa hanya berubah kalau kamu yang menyetujuinya.",
      "Naikkan batasnya Tolak",
    ]) {
      expect(shown).toContain(text);
    }
    expect(shown.match(/25 Des 14\.02 disetujui/g)).toHaveLength(2);
    expect(shown).not.toMatch(/Ubah|pelanggan|misimu|null/);
  });

  it("diumumkan sebagai usulan, bukan izin untuk seseorang", () => {
    expect(askingLine(proposal)).toBe("Restu mengusulkan batas baru");
    expect(askingSentence(proposal)).toBe("Restu mengusulkan batas baru: naikkan batas diskon otomatis dari 10% jadi 20%.");
  });

  it.each([
    ["approved", "Batas baru berlaku mulai permintaan berikutnya.", "DIRESTUI"],
    ["rejected", "Batasnya tetap, dan hitungannya mulai lagi dari nol.", "DITOLAK"],
    ["expired", "Waktu habis, jadi batasnya tetap.", null],
  ] as const)("sesudah %s, yang disebut nasib batasnya, bukan pelanggannya", (status, next, stamp) => {
    const shown = textOf(markupOf(DecidedCard, { approval: { ...proposal, status, decidedAt: "14.05" }, ownerName: "Rina", isFresh: false }));
    expect(shown).toContain(next);
    expect(shown).not.toMatch(/pelanggan|misimu|melanjutkan/);
    if (stamp) expect(shown).toContain(stamp);
    else expect(shown).not.toMatch(/DIRESTUI|DITOLAK/);
  });
});

describe("kartu dari misi, yang tidak punya pelanggan", () => {
  const nobody = { customerId: null, customerName: null };
  const reminder: CardApproval = { ...pending, ...nobody, card: { ...pending.card, title: "Kirim pengingat ke 2 pelanggan", button: "Kirim pengingat", quote: "Tagih semua yang belum bayar", form: null } };
  const frame = { isFirst: true, source: null, onDecide: async () => null };

  it("menyebut misimu, bukan nama yang kosong", () => {
    expect(askingLine(reminder)).toBe("Restu minta izin untuk misimu");
    expect(askingSentence({ ...reminder, isQuestion: true, card: question.card })).toBe("Restu bertanya soal misimu: Boleh dikirim sebagai kado?");
    const shown = textOf(markupOf(PendingCard, { approval: reminder, ...frame }));
    expect(shown).toContain("Perintahmu: “Tagih semua yang belum bayar”");
    expect(shown).not.toMatch(/null|undefined/);
    expect(textOf(markupOf(PendingCard, { approval: { ...question, ...nobody }, ...frame }))).toContain("Dibaca AI untuk melanjutkan misimu.");
  });

  it("banyak pesan: tiap penerima dan pesannya terbaca sebelum disetujui, dan tombolnya menyebut jumlahnya", () => {
    const value = [
      { order_code: "KTH-1012", text: "Halo Bu Ratna, pesanannya masih kami simpan.", payment_link: true },
      { order_code: "KTH-1014", text: "Halo Kak Fajar, masih jadi pesan?", payment_link: false },
    ];
    const recipients = [
      { orderCode: "KTH-1012", customerName: "Bu Ratna", about: "KTH-1012, 1 Set Seduh V60, Rp211.000, 30 jam lalu", lastContact: null, status: "awaiting_payment" as const, totalIdr: 211_000 },
      { orderCode: "KTH-1014", customerName: "Fajar Nugroho", about: "KTH-1014, 1 Tumbler, Rp130.000, 26 jam lalu", lastContact: "Terakhir dihubungi 3 jam lalu", status: "awaiting_payment" as const, totalIdr: 130_000 },
    ];
    const card = { ...reminder.card, title: "Kirim 2 pesan ke pelanggan", button: "Kirim", impact: [], form: { field: "messages" as const, value, recipients } };
    const html = markupOf(PendingCard, { approval: { ...reminder, card }, ...frame });
    const shown = textOf(html);
    for (const { text } of value) expect(shown).toContain(text);
    for (const { customerName, about } of recipients) expect(shown).toContain(`${customerName} ${about}`);
    expect(shown).toContain("Terakhir dihubungi 3 jam lalu");
    expect(shown.match(/Tautan bayar KTH-\d+ ditempelkan/g)).toEqual(["Tautan bayar KTH-1012 ditempelkan"]);
    expect(shown).toContain("Untuk Bu Ratna dan Fajar Nugroho Kirim 2 pesan Tolak");
    expect(shown).not.toMatch(/null|undefined|Ubah/);
    expect(html).toContain('aria-label="Jangan kirim ke Fajar Nugroho"');
    // Di deretan, pesannya dibuka satu per satu, tetapi tidak ada yang hilang dari kartunya.
    const loose = textOf(markupOf(PendingCard, { approval: { ...reminder, card }, ...frame, isLoose: true }));
    for (const { text } of value) expect(loose).toContain(text);
    for (const { customerName, about } of recipients) expect(loose).toContain(`${customerName} ${about}`);
    expect(loose).toContain("Kirim 2 pesan Tolak");
  });

  it("banyak pesan: penerima yang keempat dan seterusnya cukup disebut jumlahnya", () => {
    const names = ["Bu Ratna", "Fajar Nugroho", "Lia Kusuma", "Mbak Intan", "Dimas Aryo"];
    const value = names.map((_name, index) => ({ order_code: `KTH-101${index}`, text: "Halo, pesanannya masih kami simpan.", payment_link: false }));
    const recipients = names.map((customerName, index) => ({ orderCode: `KTH-101${index}`, customerName, about: "", lastContact: null, status: "awaiting_payment" as const, totalIdr: 1_000 }));
    const card = { ...reminder.card, impact: [], form: { field: "messages" as const, value, recipients } };
    expect(textOf(markupOf(PendingCard, { approval: { ...reminder, card }, ...frame }))).toContain("Untuk Bu Ratna, Fajar Nugroho, Lia Kusuma, dan 2 lainnya Kirim");
  });

  it("sesudah ditolak, yang disebut misinya, bukan tawaran ke pelanggan", () => {
    const show = (change: Partial<ApprovalView>) => textOf(markupOf(DecidedCard, { approval: { ...decided(change), ...nobody }, ownerName: "Rina", isFresh: false }));
    expect(show({ status: "rejected" })).toContain("Ditolak. Restu melanjutkan misimu tanpa aksi ini.");
    expect(show({ ...question, status: "rejected" })).toContain("Dilewati. Restu melanjutkan misimu tanpa jawabanmu.");
    expect(show({ status: "approved" })).toContain("Direstui. Restu melanjutkan.");
  });
});
