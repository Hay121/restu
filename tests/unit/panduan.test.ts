import { describe, expect, it, vi } from "vitest";
import type { StageView } from "@/agent/trace/stage";
import { GUIDE, type GuideStep } from "@/domain/demo/scenarios";
import { Guide as Ticket } from "@/ui/stage/guide";
import { liveStepOf, obstacleOf, phaseOf, useGuide, type Phase } from "@/ui/stage/use-guide";
import { openScreen } from "./live-view";
import { calmStage, markupOf, textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

// Langkah yang ditawarkan dipegang Stage. Di sini keduanya dipasang bersama.
type Props = Omit<Parameters<typeof Ticket>[0], "offer"> & { onPick: Parameters<typeof useGuide>[2]; phase?: Phase | null };
const Guide = ({ onPick, phase = "ready", ...props }: Props) => Ticket({ ...props, offer: useGuide(props.steps, props.done, onPick, () => phase) });

// Bilahnya saja, tanpa isi daftar periksanya.
const markup = (done: number[], steps = GUIDE) => markupOf(Guide, { steps, done, onPick: () => {} });
const bar = (done: number[], steps = GUIDE) => textOf(markup(done, steps).split("<dialog")[0] ?? "").trim();
const rows = (done: number[]) => markup(done).split("<li").slice(1).map(textOf);

describe("bilah Panduan", () => {
  it("menawarkan langkah pertama yang belum selesai, dengan satu kalimat tentang yang dicoba", () => {
    expect(bar([])).toBe("Panduan 0/9 selesai 0 dari 9 langkah selesai Mulai di sini: 1. Pesanan biasa. Kirim teksnya sebagai Sari. Coba langkah 1");
    expect(bar([1, 2, 4])).toBe("Panduan 3/9 selesai 3 dari 9 langkah selesai Berikutnya: 3. Bayar sampai kurir. Tekan “Pelanggan membayar” di pesanan Sari. Coba langkah 3");
  });

  // Menekannya lagi akan menimpa teks yang sudah terisi, padahal tinggal dikirim.
  it("sesudah dicoba, tombolnya hilang, dan kalimatnya menyebut yang harus diputuskan begitu Restu menunggu", () => {
    const props: Props = { steps: GUIDE, done: [1], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).toContain("Coba langkah 2");
    press("langkah 2");
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(GUIDE[1]);
    expect(shown()).toMatch(/2\. Diskon di atas batas\. Kirim teksnya sebagai Dimas\. $/);
    props.phase = "working";
    expect(shown()).toMatch(/2\. Diskon di atas batas\. Restu mencocokkan diskonnya dengan batasmu\. $/);
    props.phase = "waiting";
    expect(shown()).toMatch(/2\. Diskon di atas batas\. Putuskan di Meja pemilik, misalnya ubah jadi 15%\. $/);
  });

  it("sesudah teksnya terisi, tiap langkah menyebut yang tinggal ditekan", () => {
    const told = GUIDE.map(({ number }) => {
      const { html, press } = openScreen(Guide, { steps: GUIDE, done: [], onPick: vi.fn() });
      press(`untuk langkah ${number}`);
      return textOf(html().split("<dialog")[0] ?? "").split(`${number}. ${GUIDE[number - 1]!.title}. `)[1]?.trim();
    });
    expect(told).toEqual([
      "Kirim teksnya sebagai Sari.",
      "Kirim teksnya sebagai Dimas.",
      "Tekan “Pelanggan membayar” di pesanan Sari.",
      "Kirim teksnya sebagai Yoga.",
      "Tekan “Kirim perintah”.",
      "Kirim teksnya sebagai Pembeli Iseng.",
      "Kirim teksnya sebagai Fajar.",
      "Kirim teksnya sebagai Sari.",
      "Kirim teksnya, lalu tekan Jeda selagi Restu bekerja.",
    ]);
  });

  // Misalnya teksnya diganti dulu, dihapus, atau Jeda-nya tidak sempat ditekan.
  it("yang sudah terkirim tetapi belum tercentang bisa dicoba lagi dari karcisnya", () => {
    const props: Props = { steps: GUIDE, done: [], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    press("untuk langkah 9");
    for (const phase of ["ready", "arriving", "working", "waiting", null] as const) {
      props.phase = phase;
      expect(shown(), String(phase)).not.toContain("Coba");
    }
    props.phase = "idle";
    expect(shown()).toMatch(/9\. Jeda selagi bekerja\. Langkah ini belum selesai\. Coba lagi langkah 9 $/);
    press("Coba lagi");
    expect(props.onPick).toHaveBeenCalledTimes(2);
  });

  it("begitu langkah yang dicoba selesai, menyebutnya lalu menawarkan yang berikutnya", () => {
    const props = { steps: GUIDE, done: [] as number[], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    press("langkah 1");
    expect(shown()).not.toContain("Langkah 1 selesai.");
    props.done = [1];
    expect(shown()).toMatch(/Langkah 1 selesai\. Berikutnya: 2\. Diskon di atas batas\. Coba langkah 2 $/);
    press("langkah 2");
    expect(shown()).not.toContain("Langkah 1 selesai.");
  });

  // Misalnya pesanannya dibayar dari halaman bayar, bukan dari tombol di langkah 3.
  it("langkah yang selesai tanpa dipilih dari karcisnya juga disebut, asal tidak ada langkah lain yang sedang dicoba", () => {
    const props = { steps: GUIDE, done: [1], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).not.toContain("selesai.");
    props.done = [1, 3];
    expect(shown()).toMatch(/Langkah 3 selesai\. Berikutnya: 2\. Diskon di atas batas\./);
    press("langkah 2");
    props.done = [1, 3, 8];
    expect(shown()).toContain("2. Diskon di atas batas. Kirim teksnya sebagai Dimas.");
    expect(shown()).not.toContain("selesai.");
  });

  it("selama Restu bekerja, tiap langkah menyebut yang sedang terjadi, tetapi hanya untuk langkah yang dicoba", () => {
    for (const step of GUIDE) {
      const props: Props = { steps: GUIDE, done: [], onPick: vi.fn(), phase: "working" };
      const { html, press } = openScreen(Guide, props);
      const shown = () => textOf(html().split("<dialog")[0] ?? "");
      expect(shown()).not.toContain(step.busy);
      press(`untuk langkah ${step.number}`);
      expect(shown()).toContain(`${step.number}. ${step.title}. ${step.busy} `);
    }
  });

  // Di ponsel Jejaknya sedang tidak terlihat, jadi karcisnya yang menceritakan langkah rencananya.
  it("selama Restu bekerja, menyebut langkah rencananya yang sedang dikerjakan, kecuali di langkah Jeda", () => {
    const live = "Restu mengerjakan 2 dari 5: Cek ongkir";
    const working = (number: number) => {
      const { html, press } = openScreen(Guide, { steps: GUIDE, done: [], onPick: vi.fn(), phase: "working", live });
      press(`untuk langkah ${number}`);
      return textOf(html().split("<dialog")[0] ?? "");
    };
    expect(working(1)).toContain(`${GUIDE[0]!.busy} ${live}`);
    expect(working(9)).toContain("Tekan Jeda sekarang.");
    expect(working(9)).not.toContain(live);
  });

  // Karcisnya setinggi dua baris di layar 360 px. Yang lebih panjang membuat seluruh layarnya turun.
  it("judul dan kalimatnya muat di karcis ponsel", () => {
    for (const { title, busy, soon = "", asks = "" } of GUIDE) {
      expect(title.length, title).toBeLessThanOrEqual(20);
      for (const sentence of [busy, soon, asks]) expect(sentence.length, sentence).toBeLessThanOrEqual(66);
    }
  });

  // Batas Kuasanya bisa diperketat pengunjung, jadi langkah mana pun bisa berakhir dengan Kartu Restu.
  it("selama Restu menunggu, menyebut yang harus diputuskan di langkah mana pun", () => {
    const waiting = (number: number) => {
      const { html, press } = openScreen(Guide, { steps: GUIDE, done: [], onPick: vi.fn(), phase: "waiting" });
      press(`untuk langkah ${number}`);
      return textOf(html().split("<dialog")[0] ?? "");
    };
    expect(waiting(1)).toMatch(/1\. Pesanan biasa\. Restu menunggu keputusanmu di Meja pemilik\. $/);
    expect(waiting(5)).toMatch(/5\. Tagih sekaligus\. Pesan ke banyak pelanggan tetap menunggu restumu\. $/);
  });

  it("sesudah semuanya selesai, mengajak menguji sendiri batasnya", () => {
    const all = GUIDE.map(({ number }) => number);
    expect(bar(all)).toBe("Panduan 9/9 selesai 9 dari 9 langkah selesai Semua langkah selesai! Sekarang coba akali Restu sendiri. Buka Uji Batas");
    expect(markup(all)).toContain('href="/uji-batas"');
  });

  // Juri kedua membuka toko yang semua langkahnya sudah dicentang juri pertama.
  describe("langkah yang sudah tercentang", () => {
    const all = GUIDE.map(({ number }) => number);
    const open = (change: Partial<Props> = {}) => {
      const props: Props = { steps: GUIDE, done: all, onPick: vi.fn(), isShared: true, ...change };
      const { html, press } = openScreen(Guide, props);
      return { props, press, shown: () => textOf(html().split("<dialog")[0] ?? "") };
    };

    it("bisa dicoba lagi di toko bersama, tanpa mengaku kamu yang pernah mencobanya", () => {
      const { shown, press } = open();
      expect(shown()).toContain("pernah dicoba di toko bersama ini");
      expect(shown()).not.toMatch(/Semua langkah selesai|Uji Batas/);
      press("untuk langkah 6");
      expect(shown()).toMatch(/6\. Coba bajak Restu\. Kirim teksnya sebagai Pembeli Iseng\. $/);
    });

    // Centangnya sudah ada sejak awal, jadi selesainya dibaca dari Restu yang sibuk lalu diam lagi.
    it("dituntun sampai selesai, lalu ditawari langkah sesudahnya", () => {
      const { props, shown, press } = open();
      press("untuk langkah 2");
      expect(shown()).toMatch(/2\. Diskon di atas batas\. Kirim teksnya sebagai Dimas\. $/);
      props.phase = "working";
      expect(shown()).toContain("Restu mencocokkan diskonnya");
      props.phase = "waiting";
      expect(shown()).toContain("Putuskan di Meja pemilik");
      props.phase = "idle";
      shown(); // Layarnya digambar sekali dengan keadaan terakhirnya.
      expect(shown()).toMatch(/Langkah 2 selesai\. Berikutnya: 3\. Bayar sampai kurir\. Coba langkah 3 $/);
      props.phase = "working"; // Pengunjung menulis bebas ke pelanggan yang sama.
      expect(shown()).toContain("Langkah 2 selesai.");
    });

    it("belum selesai selama Restu belum pernah bekerja, atau percakapannya sedang tidak terbuka", () => {
      const { props, shown, press } = open();
      press("untuk langkah 1");
      expect(shown()).not.toContain("selesai. Berikutnya");
      props.phase = "working";
      shown();
      props.phase = null;
      expect(shown()).toContain("1. Pesanan biasa. Kirim teksnya sebagai Sari.");
      expect(shown()).not.toContain("Langkah 1 selesai.");
    });

    it("yang terakhir diikuti kalimat penutupnya, dan yang belum pernah dicoba tetap didahulukan", () => {
      const repeat = (number: number, done = all) => {
        const { props, shown, press } = open({ done });
        press(`untuk langkah ${number}`);
        for (const phase of ["working", "idle"] as const) {
          props.phase = phase;
          shown();
        }
        return shown();
      };
      expect(repeat(9)).toContain("Semua langkah pernah dicoba");
      expect(repeat(1, [1, 2])).toMatch(/Langkah 1 selesai\. Berikutnya: 3\. /);
    });
  });

  it("yang menghalangi langkahnya disebut lebih dulu daripada petunjuknya", () => {
    const { html, press } = openScreen(Guide, { steps: GUIDE, done: [], onPick: vi.fn(), obstacle: { text: "Restu masih dijeda. Tekan “Nyalakan lagi” dulu." } });
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).toContain("Kirim teksnya sebagai Sari.");
    press("langkah 1");
    expect(shown()).toMatch(/1\. Pesanan biasa\. Restu masih dijeda\. Tekan “Nyalakan lagi” dulu\. $/);
  });

  it("yang butuh langkah lain dulu langsung menawarkan langkah itu", () => {
    const props: Props = { steps: GUIDE, done: [], onPick: vi.fn(), obstacle: { text: "Belum ada tagihan Sari.", first: 1 } };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    press("untuk langkah 3");
    expect(shown()).toMatch(/3\. Bayar sampai kurir\. Belum ada tagihan Sari\. Kerjakan langkah 1 dulu\. Coba langkah 1 $/);
    press("Coba");
    expect(props.onPick).toHaveBeenLastCalledWith(GUIDE[0]);
  });

  // Restu baru mulai beberapa detik sesudah pesannya masuk. Jeda yang ditekan sebelum itu tidak menghentikan apa pun.
  it("langkah Jeda baru menyuruh menekannya sesudah Restu benar-benar bekerja", () => {
    const props: Props = { steps: GUIDE, done: [], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    press("untuk langkah 9");
    props.phase = "arriving";
    expect(shown()).toContain("Restu mulai beberapa detik lagi. Siap-siap tekan Jeda.");
    expect(shown()).not.toContain("sekarang");
    props.phase = "working";
    expect(shown()).toContain("Tekan Jeda sekarang.");
    press("untuk langkah 1");
    props.phase = "arriving";
    expect(shown()).toContain("1. Pesanan biasa. Pesannya sudah masuk. Restu mulai beberapa detik lagi.");
  });

  it("langkah yang fiturnya dimatikan tidak ikut dihitung, walau pernah dikerjakan", () => {
    expect(bar([1, 7], GUIDE.filter(({ number }) => number !== 7))).toContain("Panduan 1/8 selesai");
  });

  it("langkah yang dipilih dari daftarnya tetap ditawarkan sampai selesai", () => {
    const props = { steps: GUIDE, done: [1], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const offered = () => textOf(html()).match(/(?:langkah selesai|Mulai di sini:|Berikutnya:) \d\. (.*?)\. /)?.[1];
    expect(offered()).toBe(GUIDE[1]?.title);
    press("untuk langkah 4");
    expect(props.onPick.mock.calls).toEqual([[GUIDE[3]]]);
    expect(offered()).toBe(GUIDE[3]?.title);
    props.done = [1, 4];
    expect(offered()).toBe(GUIDE[1]?.title);
  });
});

it.each([
  ["mati", false, "/demo?presentasi=1", "Nyalakan Mode Presentasi"],
  ["menyala", true, "/demo", "Matikan Mode Presentasi"],
])("selama Mode Presentasi %s, tautannya menuju sebaliknya", (_state, isPresenting, address, name) => {
  const html = markupOf(Guide, { steps: GUIDE, done: [], onPick: () => {}, isPresenting });
  expect(html.match(/<a [^>]*href="([^"]*)"[^>]*>([^<]*Mode Presentasi)</)?.slice(1)).toEqual([address, name]);
});

// Batas diskonnya bisa diubah pengunjung, dan langkah ketiga membutuhkan pesanan dari langkah pertama.
it("petunjuknya tetap benar sesudah batasnya diubah, dan menyebut langkah yang bergantung pada langkah lain", () => {
  expect(GUIDE[1]?.hint).not.toContain("10%");
  expect(textOf(markup([]))).toContain("Urutannya bebas, kecuali “Bayar sampai kurir” yang melanjutkan “Pesanan biasa”.");
});

describe("daftar periksa", () => {
  it("memuat semua langkah, dan yang selesai disebut selesai", () => {
    const shown = rows([2]);
    expect(shown).toHaveLength(GUIDE.length);
    GUIDE.forEach(({ title, hint, number }, index) => {
      expect(shown[index]).toContain(hint);
      expect(shown[index]?.includes(`${title} sudah selesai`)).toBe(number === 2);
    });
  });

  it("tombolnya menyebut apa yang dikerjakannya", () => {
    const buttons = rows([]).map((row) => row.match(/(Isi teksnya|Isi perintahnya|Buka pesanannya) untuk langkah (\d)/)?.slice(1));
    expect(buttons).toEqual(GUIDE.map(({ number }) => [number === 3 ? "Buka pesanannya" : number === 5 ? "Isi perintahnya" : "Isi teksnya", String(number)]));
  });
});

describe("yang sedang terjadi pada langkah yang dicoba", () => {
  const chat = GUIDE[0]!;
  const mission = GUIDE.find(({ customer }) => !customer)!;
  const run = { trigger: "owner_mission", status: "running", finishedAt: null } as StageView["runs"][number];

  const seenBy = (step: GuideStep, change: Partial<StageView>, customerName = "Sari Wulandari", box: Partial<Parameters<typeof phaseOf>[3]> = {}) =>
    phaseOf({ ...calmStage, ...change }, step, customerName, { isLoading: false, isFilled: false, ...box });
  const written = { id: "m1", sender: "customer" as const, text: "Halo", picture: null, time: "14.00" };

  it("mengikuti percakapan yang dibuka, atau misinya bila langkahnya perintah pemilik", () => {
    expect(seenBy(chat, { activity: "working" })).toBe("working");
    expect(seenBy(mission, { activity: "working" })).toBe("idle");
    expect(seenBy(mission, { runs: [run] })).toBe("working");
    expect(seenBy(mission, { runs: [{ ...run, status: "waiting_approval" }] })).toBe("waiting");
    expect(seenBy(mission, { runs: [{ ...run, status: "completed", finishedAt: "2026-12-27T07:00:00.000Z" }] })).toBe("idle");
  });

  it("yang teksnya masih di kotaknya tinggal dikirim", () => {
    const filled = { isFilled: true };
    expect(seenBy(chat, { activity: "idle" }, undefined, filled)).toBe("ready");
    expect(seenBy(chat, { activity: "idle" }, undefined, { ...filled, isLoading: true })).toBe("ready");
    expect(seenBy(chat, { activity: "working" }, undefined, filled)).toBe("working");
    expect(seenBy(mission, {}, undefined, filled)).toBe("ready");
    expect(seenBy(chat, { activity: "idle" })).toBe("idle");
  });

  it("pesan yang baru masuk dibedakan dari yang sudah dikerjakan", () => {
    const working = { activity: "working" as const, chat: [written] };
    expect(seenBy(chat, working)).toBe("arriving");
    expect(seenBy(chat, { ...working, runs: [{ ...run, trigger: "customer_message" }] })).toBe("working");
  });

  it("langkah rencananya dibaca dari pekerjaan yang sedang berjalan untuk langkah itu", () => {
    const plan = [{ title: "Cek stok", status: "done" }, { title: "Cek ongkir ke Tebet", status: "in_progress" }] as StageView["runs"][number]["plan"];
    const answering = { ...run, trigger: "customer_message" as const, plan };
    expect(liveStepOf([answering], chat)).toBe("Restu mengerjakan 2 dari 2: Cek ongkir ke Tebet");
    expect(liveStepOf([answering], mission)).toBeNull();
    expect(liveStepOf([{ ...answering, plan: [] }], chat), "belum menyusun rencana").toBeNull();
    expect(liveStepOf([{ ...answering, status: "completed" }], chat)).toBeNull();
    expect(liveStepOf([{ ...run, plan }], mission)).toContain("Cek ongkir ke Tebet");
  });

  it("tidak diketahui selama yang dibuka pelanggan lain, isinya masih dibaca, atau pekerjaannya macet", () => {
    for (const activity of ["idle", "working", "waiting"] as const) {
      expect(seenBy(chat, { activity }, "Dimas Aryo")).toBeNull();
      expect(seenBy(chat, { activity }, undefined, { isLoading: true })).toBeNull();
    }
    expect(seenBy(chat, { activity: "stuck" })).toBeNull();
  });
});

describe("yang menghalangi langkahnya", () => {
  const [chat] = GUIDE;
  const mission = GUIDE.find(({ customer }) => !customer);
  const proof = GUIDE.find(({ hasProof }) => hasProof);
  const met = (...[stage, step, customerName]: Partial<Parameters<typeof obstacleOf>>) => obstacleOf(stage ?? calmStage, step, customerName ?? "Sari Wulandari", false);
  const obstacle = (...args: Parameters<typeof met>) => met(...args)?.text ?? null;
  const held = { ...calmStage, conversation: { id: "c1", isBlocked: false, isTakenOver: true, unanswered: [], openTask: null } };
  const paused = { ...calmStage, agent: { ...calmStage.agent, isPaused: true } };

  it("Restu dijeda: berlaku untuk semua langkah, kecuali selagi pekerjaannya masih ditutup", () => {
    for (const step of [chat, mission]) expect(obstacle(paused, step, "Dimas Aryo")).toBe("Restu masih dijeda. Tekan “Nyalakan lagi” dulu.");
    expect(obstacle({ ...paused, activity: "stopping" }, chat)).toBeNull();
  });

  it("percakapannya kamu pegang: hanya untuk pelanggan di langkah itu", () => {
    expect(obstacle(held, chat)).toBe("Kamu masih memegang percakapannya. Kembalikan dulu ke Restu.");
    expect(obstacle(held, mission)).toBeNull();
    expect(obstacle(calmStage, chat)).toBeNull();
  });

  it("yang sedang dibuka pelanggan lain, atau pekerjaannya macet: disebut di mana lanjutannya", () => {
    expect(obstacle(held, chat, "Dimas Aryo")).toBe("Lanjutkan di percakapan Sari.");
    expect(obstacleOf(calmStage, chat, "Dimas Aryo", true)).toBeNull();
    expect(obstacle({ ...calmStage, activity: "stuck" }, chat)).toBe("Restu berhenti di tengah jalan. Sebabnya ada di Meja pemilik.");
  });

  it("membayar butuh pesanan dari langkah 1, dan yang baru dibayar tidak dianggap terlambat", () => {
    const pay = GUIDE.find(({ text }) => !text);
    const having = (...statuses: StageView["orders"][number]["status"][]) => ({ ...calmStage, orders: statuses.map((status) => ({ status }) as StageView["orders"][number]) });
    for (const stage of [having(), having("delivered"), having("draft")]) expect(met(stage, pay)).toEqual({ text: "Belum ada tagihan Sari.", first: 1 });
    for (const status of ["awaiting_payment", "paid", "processing"] as const) expect(obstacle(having("delivered", status), pay), status).toBeNull();
    expect(obstacle(having(), chat)).toBeNull();
  });

  it("bukti transfer butuh tagihan yang belum dibayar", () => {
    expect(obstacle({ ...calmStage, canAttachProof: false }, proof, "Fajar Nugroho")).toBe("Fajar tidak punya tagihan lagi. Kembalikan dulu tokonya ke awal.");
    expect(obstacle({ ...calmStage, canAttachProof: true }, proof, "Fajar Nugroho")).toBeNull();
    expect(obstacleOf({ ...calmStage, canAttachProof: false }, proof, "Fajar Nugroho", true)).toBeNull();
  });
});
