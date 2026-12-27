import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import type { Mood } from "@/ui/art/restu";
import { countFailed } from "@/ui/trace/plan";
import { refusedIn } from "@/ui/trace/refused";
import type { CardApproval } from "./card-frame";
import { eventsAfter } from "./results";

type Run = StageView["runs"][number];
type News = Pick<StageView, "activity"> & { run: Run | undefined };
// isGuideDone: semua langkah Panduan sudah dicoba. Langkah terakhirnya Jeda, jadi tanpa ini penutupnya Restu yang tidur.
type Moment = { stage: StageView; news: News; customerName: string; isLoading: boolean; freshId: string | null; isGuideDone?: boolean };
export type Speech = { mood: Mood; text: string };

// Yang dikabarkan: percakapan yang dibuka selama urusannya belum beres, selain itu run teratas di Jejak, termasuk misi.
export function newsworthy({ activity, runs, stuckRun, agent }: StageView): News {
  const [latest] = runs;
  if (activity === "stuck") return { activity, run: stuckRun ?? undefined };
  if (activity !== "idle" && activity !== "waiting") return { activity, run: runs.find(({ trigger }) => trigger !== "owner_mission") };
  if (latest?.status === "running") return { activity: agent.isPaused ? "stopping" : "working", run: latest };
  return { activity, run: latest };
}

// Yang diucapkan sosok Restu di kepala Meja pemilik, dan wajahnya. Hanya di sini ia menyebut dirinya "aku".
export function speechOf({ stage, news: { activity, run }, customerName, isLoading, freshId, isGuideDone = false }: Moment): Speech {
  const { agent, conversation, approvals } = stage;
  const name = calledAs(customerName);
  const asked = approvals.find(({ status }) => status === "pending");
  if (isLoading) return { mood: "calm", text: `Sebentar, kubuka dulu catatan ${name}.` };
  if (activity === "stopping") return { mood: "calm", text: "Sebentar, kututup dulu satu langkah ini." };
  if (agent.blownBecause) return { mood: "asleep", text: "Sekringnya putus, jadi aku berhenti dulu." };
  if (agent.isPaused) return isGuideDone ? { mood: "happy", text: "Semua langkahnya sudah kamu coba. Nyalakan aku lagi, ya." } : { mood: "asleep", text: "Aku sedang dijeda, jadi diam dulu." };
  if (asked) return { mood: "asking", text: `Permisi, ${requestOf(asked)}` };
  if (conversation?.isTakenOver) return { mood: "calm", text: `Kamu yang melayani ${name}. Aku diam dulu.` };
  if (activity === "stuck") return { mood: "puzzled", text: "Maaf, yang ini belum beres." };

  // Terima kasihnya berhenti begitu ada pekerjaan baru sesudah keputusan itu. Usulan batas baru tidak punya run.
  const fresh = approvals.find(({ id }) => id === freshId);
  const isRecent = fresh && (fresh.isProposal ? activity !== "working" : eventsAfter(fresh, stage.runs.slice(0, 1)) !== undefined);
  if (isRecent) return replyTo(fresh, stage.runs[0]);
  if (activity === "working") return { mood: "calm", text: run?.trigger === "owner_mission" ? "Siap, perintahmu sedang kukerjakan." : `Sebentar, kuurus dulu ${name}.` };
  if (run?.trigger === "owner_mission") return closing(run);
  if (!conversation) return { mood: "calm", text: `Begitu ${name} menulis, langsung kujawab.` };
  if (run?.trigger === "customer_message" && refusedIn(run.events.filter((event) => event.kind === "tool"))) return { mood: "calm", text: `Permintaan ${name} dilarang aturan toko, jadi kutolak.` };
  if (conversation.isBlocked) return { mood: "calm", text: `Pesan ${name} tidak kubalas, karena kamu blokir.` };
  return { mood: "calm", text: `Chat ${name} kujaga. Yang penting kutanyakan dulu ke kamu.` };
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
  if (form?.field === "percent") return `${name ?? "pelanggan"} minta diskon ${form.value}%. Boleh?`;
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
