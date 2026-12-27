import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { StageView } from "@/agent/trace/stage";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { Desk } from "@/ui/stage/desk";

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

const mission = { templates: MISSION_TEMPLATES, text: "", onText: () => {}, sendRef: { current: null } };
export const deskMarkup = (change: Partial<StageView> = {}, { customerName = "Dimas Aryo", isLoading = false } = {}) =>
  markupOf(Desk, { stage: { ...calmStage, ...change }, ownerName: "Rina", customerName, isLoading, act: async () => null, onOpenChat: () => {}, mission });
export const showDesk = (...input: Parameters<typeof deskMarkup>) => textOf(deskMarkup(...input));
