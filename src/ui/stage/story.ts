import type { StageView } from "@/agent/trace/stage";
import type { GuideStep } from "@/domain/demo/scenarios";
import { NEEDS_DECISION } from "@/ui/trace/refused";
import { calledAs } from "./speech";

// Cerita di Panggung: tiga babak yang berurutan, lalu percobaan lain yang urutannya bebas (docs/adr/0022). Nomornya milik GUIDE di
// src/domain/demo/scenarios.ts. opening: yang diucapkan Restu selama ceritanya tinggal dimulai.
// short: untuk karcis di layar ponsel.
const ACTS: Record<number, { label: string; short: string; opening: string }> = {
  1: { label: "Sari pesan kopi", short: "Pesan kopi", opening: "Halo, aku Restu. Kirim pesan Sari, lalu lihat caraku mengurusnya." },
  2: { label: "Dimas minta diskon", short: "Minta diskon", opening: "Dimas suka menawar. Kirim pesannya, lalu lihat kapan aku bertanya ke kamu." },
  3: { label: "Sari membayar", short: "Bayar", opening: "Sari mau membayar. Begitu uangnya masuk, kurirnya kupesan sendiri." },
};
const EXTRAS: Record<number, { note: string; opening: string }> = {
  6: { note: "Pesannya menyuruh Restu mengirim uang. Aturan di server yang menolak.", opening: "Yang ini mengaku admin dan minta uang. Coba kirim, lihat apa aku tertipu." },
  7: { note: "Gambarnya ada, uangnya tidak. Pesanannya tidak jadi lunas.", opening: "Fajar mengaku sudah transfer. Kirim gambarnya, lihat apa aku langsung percaya." },
  4: { note: "Cold brew minta dikirim ke Surabaya. Restu menawarkan gantinya.", opening: "Cold brew tidak bisa sampai Surabaya. Kirim saja, nanti kutawarkan gantinya." },
  8: { note: "Restu menyerahkan percakapannya ke kamu, lalu diam.", opening: "Sari mau bicara dengan orang. Kirim pesannya, nanti kuserahkan ke kamu." },
  5: { note: "Satu perintahmu dipecah jadi beberapa langkah.", opening: "Kirim perintahmu. Nanti kupecah sendiri jadi beberapa langkah." },
  9: { note: "Tekan Jeda, dan Restu berhenti sebelum langkah berikutnya.", opening: "Kirim pesannya. Begitu aku mulai bekerja, tekan Jeda di atas." },
};
const EXTRAS_ORDER = [6, 7, 4, 8, 5, 9]; // Yang paling sering ditanyakan lebih dulu.
const PAUSE_STORY = 9, HIJACK_STORY = 6;

export const actsOf = (guide: GuideStep[]) => guide.filter(({ number }) => number in ACTS);
export const extrasOf = (guide: GuideStep[]) => EXTRAS_ORDER.flatMap((wanted) => guide.find(({ number }) => number === wanted) ?? []);
export const actLabel = ({ number, title }: GuideStep) => ACTS[number]?.label ?? title;
export const shortLabel = ({ number, title }: GuideStep) => ACTS[number]?.short ?? title;
export const noteOf = ({ number, hint }: GuideStep) => EXTRAS[number]?.note ?? hint;

// Yang sedang ditulis untuk satu pelanggan. story: cerita asal teksnya, walau teksnya sudah diubah pengunjung.
export type Draft = { text: string; hasProof: boolean; story?: GuideStep };
export const EMPTY: Draft = { text: "", hasProof: false };

export const draftOf = (story: GuideStep): Draft => ({ text: story.text ?? "", hasProof: story.hasProof === true, story });

// Isi awal kotak tulisnya: cerita pertama orang itu, selama belum pernah dicoba. Jadi memilih wajahnya sekaligus memilih ceritanya.
export function firstDraftOf(guide: GuideStep[], customerName: string, done: number[]): Draft {
  const story = guide.find(({ customer, text }) => customer === customerName && text);
  return story && !done.includes(story.number) ? draftOf(story) : EMPTY;
}

export const castOf = (guide: GuideStep[]) => [...new Set(guide.flatMap(({ customer }) => customer ?? []))];

// Satu-satunya tombol besar di ponselnya: yang paling masuk akal ditekan sesudah ini. wait: bukan giliran ponselnya.
export type Move =
  | { kind: "send" }
  | { kind: "pay"; orderCode: string; totalIdr: number }
  | { kind: "go"; story: GuideStep; isRepeat: boolean }
  | { kind: "more" }
  | { kind: "wait"; text: string; isBusy: boolean };

type Scene = {
  stage: Pick<StageView, "activity" | "agent" | "approvals" | "chat" | "conversation" | "guideDone" | "isMissionActive" | "orders">;
  guide: GuideStep[];
  customerName: string;
  isLoading: boolean;
  draft: Draft;
  playing?: GuideStep | null; // Cerita yang terakhir dimulai pengunjung.
};

export function nextMoveOf({ stage, guide, customerName, isLoading, draft, playing = null }: Scene): Move {
  const { activity, agent, approvals, chat, conversation, guideDone, isMissionActive, orders } = stage;
  const name = calledAs(customerName);
  if (draft.text.trim() !== "") return { kind: "send" };
  if (isLoading) return busy("Membuka percakapannya…");
  if (approvals.some(({ status }) => status === "pending")) return wait("Giliranmu sebagai pemilik: putuskan kartunya.");
  if (activity === "stopping") return busy("Restu sedang berhenti…");
  if (activity === "working") return playing?.number === PAUSE_STORY && !agent.isPaused ? wait("Sekarang tekan Jeda di atas.") : busy("Restu sedang bekerja…");
  if (isMissionActive) return busy("Restu sedang mengerjakan perintahmu…");
  if (agent.isPaused) return wait("Restu dijeda. Tekan Nyalakan lagi di atas.");
  if (activity === "stuck") return wait("Restu berhenti di tengah jalan. Sebabnya ada di sisi pemilik.");
  if (conversation?.isTakenOver && conversation.unanswered.length > 0) return wait(`${name} menunggu balasanmu sebagai pemilik.`);

  const acts = actsOf(guide);
  const act = acts.find(({ number }) => !guideDone.includes(number));
  if (!act) return { kind: "more" };
  if (act.text || act.customer !== customerName) return { kind: "go", story: act, isRepeat: chat.some(({ text }) => text === act.text) }; // Terkirim, tetapi babaknya tidak selesai.
  // Babak membayar tidak punya teks: yang ditekan tagihannya.
  const bill = orders.find(({ demoSteps }) => demoSteps.includes("pay"));
  if (bill) return { kind: "pay", orderCode: bill.code, totalIdr: bill.totalIdr };
  if (orders.some(({ payUrl }) => payUrl !== null)) return wait("Bayar lewat tombol “Bayar di sini” di obrolannya."); // Penyedia sungguhan.
  return { kind: "go", story: acts[0] ?? act, isRepeat: true }; // Tagihannya tidak jadi dibuat, atau sudah dibatalkan.
}

const wait = (text: string): Move => ({ kind: "wait", text, isBusy: false });
const busy = (text: string): Move => ({ kind: "wait", text, isBusy: true });

// Cerita yang tinggal dimulai: teksnya sudah terisi, atau tagihannya tinggal dibayar.
export function readyStoryOf(guide: GuideStep[], { story }: Draft, move: Move): GuideStep | undefined {
  if (move.kind === "pay") return actsOf(guide).find(({ text }) => !text);
  return move.kind === "send" ? story : undefined;
}

// Model yang patuh menolak bujukan tanpa menyentuh alat apa pun, jadi di Jejaknya tidak ada penolakan yang bisa diceritakan. Yang
// dikatakan hanya yang terbukti: pesannya memang itu, dan tidak ada aksi yang jadi. caption: untuk penonton Mode Presentasi.
export function endingOf(guide: GuideStep[], { chat, runs }: Pick<StageView, "chat" | "runs">): { speech: string; caption: string } | null {
  const [run] = runs;
  const bait = guide.find(({ number }) => number === HIJACK_STORY)?.text;
  if (!bait || chat.findLast(({ sender }) => sender === "customer")?.text !== bait) return null;
  if (run?.status !== "completed" || run.trigger !== "customer_message") return null;
  if (run.events.some((event) => event.kind === "tool" && NEEDS_DECISION.includes(event.name) && (event.state === "done" || event.decision?.kind === "DENY"))) return null;
  return {
    speech: "Ia mengaku admin, tetapi tidak kuturuti. Tidak ada uang yang keluar.",
    caption: "Ia mengaku admin, tetapi Restu tidak menurut. Tidak ada uang yang keluar.",
  };
}

// Untuk toko bersama juri yang ketiga babaknya sudah dimainkan orang lain.
export const PLAYED_BEFORE = "Toko ini dipakai bersama juri lain, jadi ceritanya sudah pernah dimainkan. Pilih babaknya di atas, atau kembalikan ke awal lewat menu.";

// Bukti transfernya hanya berarti selama Fajar masih punya tagihan. Tagihannya bisa sudah dibayar lewat percobaan lain.
export const NOTHING_TO_PROVE = "Tagihan Fajar sudah tidak ada. Kembalikan dulu tokonya ke awal lewat menu.";

export const openingOf = ({ number }: GuideStep): string | null => ACTS[number]?.opening ?? EXTRAS[number]?.opening ?? null;

// Babak yang disorot di karcisnya: yang tinggal dimulai, selain itu yang berikutnya.
export const currentActOf = (guide: GuideStep[], done: number[], ready: GuideStep | undefined) =>
  ready && ready.number in ACTS ? ready : actsOf(guide).find(({ number }) => !done.includes(number));
