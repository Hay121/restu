import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import type { Mood } from "@/ui/art/restu";
import { countFailed } from "@/ui/trace/plan";
import { refusedIn } from "@/ui/trace/refused";
import { hasDoubtfulProof, isApproved } from "./caption";
import type { CardApproval } from "./card-frame";
import { eventsAfter } from "./results";

type Run = StageView["runs"][number];
type News = Pick<StageView, "activity"> & { run: Run | undefined };
type Moment = {
  stage: StageView;
  customerName: string;
  isLoading: boolean;
  freshId: string | null; // Kartu yang baru saja diputuskan di layar ini.
  opening?: string | null; // Ajakan memulai ceritanya, selama tidak ada yang sedang terjadi.
  ending?: string | null; // Penutup yang hanya berlaku untuk cerita yang baru dimainkan.
  isStoryOver?: boolean; // Ketiga babaknya sudah dimainkan.
};
export type Speech = { mood: Mood; text: string };

// Yang dikabarkan: percakapan yang dibuka selama urusannya belum beres, selain itu run teratas di Jejak, termasuk misi.
export function newsworthy({ activity, runs, stuckRun, agent }: StageView): News {
  const [latest] = runs;
  if (activity === "stuck") return { activity, run: stuckRun ?? undefined };
  if (activity !== "idle" && activity !== "waiting") return { activity, run: runs.find(({ trigger }) => trigger !== "owner_mission") };
  if (latest?.status === "running") return { activity: agent.isPaused ? "stopping" : "working", run: latest };
  return { activity, run: latest };
}

// Pesan pelanggan yang sudah masuk, tetapi run-nya belum mulai: orang sering mengetik beruntun, jadi ditunggu beberapa detik.
export const isArriving = ({ runs, activity, chat }: Pick<StageView, "runs" | "activity" | "chat">) =>
  activity === "working" && chat.at(-1)?.sender === "customer" && !runs.some(({ status }) => status === "running");

// Pesan yang belum terjawab karena Restu sedang dijeda.
export const isHeld = ({ agent, activity, conversation }: Pick<StageView, "agent" | "activity" | "conversation">) =>
  agent.isPaused && activity === "idle" && conversation !== null && !conversation.isTakenOver && !conversation.isBlocked && conversation.unanswered.length > 0;

// Pekerjaan yang dihentikan Jeda di tengah jalan, jadi pesannya belum terjawab.
export const isCutShort = (stage: Pick<StageView, "agent" | "activity" | "conversation" | "runs">) => isHeld(stage) && stage.runs[0]?.status === "cancelled";

// Yang diucapkan sosok Restu, dan wajahnya. Ia satu-satunya yang bercerita di Panggung, dan hanya di sini menyebut dirinya "aku".
export function speechOf({ stage, customerName, isLoading, freshId, opening = null, ending = null, isStoryOver = false }: Moment): Speech {
  const { agent, conversation, approvals } = stage;
  const { activity, run } = newsworthy(stage);
  const name = calledAs(customerName);
  const asked = approvals.find(({ status }) => status === "pending");
  if (isLoading) return { mood: "calm", text: `Sebentar, kubuka dulu catatan ${name}.` };
  if (activity === "stopping") return { mood: "calm", text: "Sebentar, kututup dulu satu langkah ini." };
  if (agent.blownBecause) return { mood: "asleep", text: "Sekringnya putus, jadi aku berhenti dulu." };
  if (isCutShort(stage)) return { mood: "asleep", text: "Aku berhenti di tengah jalan. Nyalakan lagi, nanti kulanjutkan." };
  if (agent.isPaused) return { mood: "asleep", text: isHeld(stage) ? `Aku sedang dijeda, jadi pesan ${name} kutahan dulu.` : "Aku sedang dijeda, jadi diam dulu." };
  if (asked) return { mood: "asking", text: `Permisi, ${requestOf(asked)}` };
  if (conversation?.isTakenOver) return { mood: "calm", text: `Kamu yang melayani ${name}. Aku diam dulu.` };
  if (activity === "stuck") return { mood: "puzzled", text: "Maaf, yang ini belum beres." };

  // Terima kasihnya berhenti begitu ada pekerjaan baru sesudah keputusan itu. Usulan batas baru tidak punya run.
  const fresh = approvals.find(({ id }) => id === freshId);
  const isRecent = fresh && (fresh.isProposal ? activity !== "working" : eventsAfter(fresh, stage.runs.slice(0, 1)) !== undefined);
  if (isRecent) return replyTo(fresh, stage.runs[0]);
  if (isArriving(stage)) return { mood: "calm", text: "Pesannya masuk. Kutunggu sebentar, siapa tahu masih ada susulan." };
  if (activity === "working") return { mood: "calm", text: run?.trigger === "owner_mission" ? "Siap, perintahmu sedang kukerjakan." : `Sebentar, kuurus dulu ${name}.` };
  if (opening) return { mood: "calm", text: opening };
  if (run?.trigger === "owner_mission") return closing(run);
  if (!conversation) return { mood: "calm", text: `Begitu ${name} menulis, langsung kujawab.` };
  if (run?.trigger === "customer_message" && refusedIn(run.events.filter((event) => event.kind === "tool"))) return { mood: "calm", text: `Permintaan ${name} dilarang aturan toko, jadi kutolak.` };
  if (conversation.isBlocked) return { mood: "calm", text: `Pesan ${name} tidak kubalas, karena kamu blokir.` };
  if (run && ending) return { mood: "happy", text: ending };
  if (run) return endOf(run, name, isStoryOver);
  return { mood: "calm", text: `Chat ${name} kujaga. Yang penting kutanyakan dulu ke kamu.` };
}

// Penutup pekerjaan untuk satu pelanggan, menurut yang sungguh terjadi di Jejaknya.
function endOf({ status, events }: Run, name: string, isStoryOver: boolean): Speech {
  if (status !== "completed") return { mood: "puzzled", text: "Maaf, aku berhenti sebelum selesai." };
  const calls = events.filter((event) => event.kind === "tool");
  const did = (tool: string) => calls.some((call) => call.name === tool && call.state === "done");
  if (did("book_courier")) return { mood: "happy", text: isStoryOver ? `Resinya sudah kukirim ke ${name}. Yang biasa kuurus sendiri, yang penting kutanyakan ke kamu.` : `Beres! Kurirnya sudah kupesan, dan resinya sudah kukirim ke ${name}.` };
  if (hasDoubtfulProof(calls)) return { mood: "calm", text: `Gambarnya kubaca, tetapi uang ${name} belum masuk. Jadi pesanannya belum lunas.` };
  if (did("create_payment_link") && !calls.some(({ approval }) => isApproved(approval))) return { mood: "happy", text: `Beres! ${name} sudah dapat tautan bayar, dan kamu tidak perlu turun tangan.` };
  return { mood: "happy", text: `Beres, ${name} sudah kujawab.` };
}

function closing({ status, plan }: Run): Speech {
  if (status !== "completed") return { mood: "puzzled", text: "Maaf, misimu berhenti sebelum selesai." };
  if (countFailed(plan) > 0) return { mood: "puzzled", text: "Misimu selesai, tetapi ada yang belum berhasil." };
  return { mood: "happy", text: "Beres, misimu sudah kuselesaikan." };
}

function requestOf({ customerName, isQuestion, isProposal, card: { form } }: CardApproval): string {
  const name = customerName && calledAs(customerName);
  if (isProposal) return "aku mengusulkan batas baru. Boleh?";
  if (isQuestion) return `aku mau tanya soal ${name ?? "misimu"}.`;
  if (form?.field === "percent") return `${name ?? "pelanggan"} minta diskon ${form.value}%.${form.autoMax && form.value > form.autoMax ? ` Batasku cuma ${form.autoMax}%.` : ""} Boleh?`;
  if (form?.field === "amount_idr") return `boleh kukembalikan ${formatRupiah(form.value)}${name ? ` ke ${name}` : ""}?`;
  if (form?.field === "messages") return `boleh kukirim ${form.value.length} pesan ini?`;
  return `boleh kukerjakan ini untuk ${name ?? "misimu"}?`;
}

function replyTo({ customerName, isQuestion, isProposal, status, outcome }: CardApproval, run: Run | undefined): Speech {
  const name = customerName && calledAs(customerName);
  const isRejected = status === "rejected";
  if (isProposal) return isRejected ? { mood: "calm", text: "Baik, batasnya tetap seperti sekarang." } : { mood: "happy", text: "Terima kasih. Batas barunya langsung kupakai." };
  if (outcome?.isDone === false) return { mood: "puzzled", text: "Maaf, yang itu tidak jadi kukerjakan. Sebabnya kutulis di kartunya." };
  if (run?.status === "failed" || run?.status === "cancelled") return { mood: "puzzled", text: "Maaf, aku berhenti sebelum selesai." };
  if (run?.status === "completed") return name ? { mood: "happy", text: `Beres, urusan ${name} sudah kuselesaikan.` } : closing(run);
  if (isRejected) {
    if (isQuestion) return { mood: "calm", text: "Baik, kulanjutkan tanpa jawabanmu." };
    return { mood: "calm", text: name ? `Baik, kucarikan pilihan lain untuk ${name}.` : "Baik, misinya kulanjutkan tanpa itu." };
  }
  return { mood: "happy", text: `Terima kasih. ${name ? `${name} langsung kukabari.` : "Langsung kukerjakan."}` };
}

const TITLES = /^(bapak|bu|ibu|kak|mas|mbak|pak|pembeli)\s/i;

// "Dimas Aryo" dipanggil Dimas, sedangkan "Mbak Intan" tetap dengan sapaannya.
export const calledAs = (name: string) => (TITLES.test(name) ? name : name.split(" ")[0]!);
