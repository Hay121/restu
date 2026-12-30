import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { StageView } from "@/agent/trace/stage";
import type { Zone } from "@/ui/ruler";
import { Desk } from "@/ui/stage/desk";
import { News } from "@/ui/stage/news";
import type { Phone } from "@/ui/stage/phone";
import { RestuPanel } from "@/ui/stage/restu-panel";
import { newsworthy, speechOf } from "@/ui/stage/speech";

// Panggung yang tenang: percakapan Dimas dipegang agen, dan tidak ada yang sedang dikerjakan.
export const calmStage: StageView = {
  cursor: 0,
  customerId: "dimas",
  agent: { isPaused: false, blownBecause: null, level: "mandat" },
  conversation: { id: "c1", isBlocked: false, isTakenOver: false, unanswered: [], openTask: null },
  activity: "idle",
  isMissionActive: false,
  awaitingReply: [],
  askAgainMs: null,
  approvals: [],
  chat: [],
  canAttachProof: false,
  orders: [],
  runs: [],
  stuckRun: null,
  guideDone: [],
  contents: { orders: [], products: [], customers: [] },
};

export const markupOf = <Props extends object>(component: FunctionComponent<Props>, props: Props) => renderToStaticMarkup(createElement(component, props));
// "Rp" pada jumlah yang ditulis besar memakai <small> dan menempel pada angkanya, jadi di sini juga tidak dipisah.
// Kode yang dijaga supaya tidak terpatah tetap terbaca menyambung dengan tanda baca sesudahnya.
const KEPT_CODE = /<span class="whitespace-nowrap">([A-Z]{3,}-\d+)<\/span>/g;
export const textOf = (html: string) => html.replaceAll(KEPT_CODE, "$1").replaceAll(/<\/?small[^>]*>/g, "").replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");

// Batas diskon bawaan toko demo.
export const discountLimit: Zone[] = [
  { control: "auto", from: 0, upTo: 10 },
  { control: "ask", from: 10, upTo: 30 },
  { control: "deny", from: 30, upTo: 50 },
];

type Shown = { customerName?: string; isLoading?: boolean; freshId?: string | null };

// Sisi pemilik.
export const deskMarkup = (change: Partial<StageView> = {}, { customerName = "Dimas Aryo", isLoading = false, freshId = null, ...rest }: Shown & Partial<Parameters<typeof Desk>[0]> = {}) =>
  markupOf(Desk, { stage: { ...calmStage, ...change }, ownerName: "Rina", customerName, isLoading, freshId, decide: async () => null, act: async () => null, onOpenChat: () => {}, ...rest });
export const showDesk = (...input: Parameters<typeof deskMarkup>) => textOf(deskMarkup(...input));

// Yang diucapkan Restu, dan panelnya beserta langkah-langkahnya.
export const say = (change: Partial<StageView> = {}, { customerName = "Dimas Aryo", isLoading = false, freshId = null, ...rest }: Shown & { opening?: string; ending?: string; isStoryOver?: boolean } = {}) =>
  speechOf({ stage: { ...calmStage, ...change }, customerName, isLoading, freshId, ...rest });
export const restuMarkup = (change: Partial<StageView> = {}, { isReplay = false, ...shown }: Parameters<typeof say>[1] & { isReplay?: boolean } = {}) =>
  markupOf(RestuPanel, { stage: { ...calmStage, ...change }, speech: say(change, shown), isLoading: shown.isLoading ?? false, isReplay });
export const showRestu = (...input: Parameters<typeof restuMarkup>) => textOf(restuMarkup(...input));

// Kabar satu run, seperti di halaman Percakapan. Di Panggung hanya yang berhenti atau ditolak yang tampil.
export const showNews = (change: Partial<StageView>, customerName = "Dimas Aryo") => {
  const stage = { ...calmStage, ...change };
  return textOf(markupOf(News, { ...newsworthy(stage), chat: stage.chat, customerName, onRetry: async () => null }));
};

export const quietPhone: Parameters<typeof Phone>[0] = {
  storeName: "Kopi Tepi Hujan", customerName: "Dimas Aryo", chat: [], isTakenOver: false, isPaused: false, activity: "idle", isLoading: false, isSlow: false, problem: null,
  draft: "", onDraft: () => {}, onSend: () => {}, isSending: false, proof: "unavailable", onProof: () => {}, next: { ref: { current: null }, move: { kind: "more" }, onPress: () => {} },
};
