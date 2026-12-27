import type { StageView } from "@/agent/trace/stage";
import type { GuideStep } from "@/domain/demo/scenarios";
import { forOwner } from "@/ui/trace/for-owner";
import { countFailed } from "@/ui/trace/plan";
import { pausedNote } from "./sentences";

type Run = StageView["runs"][number];
type ToolEvent = Extract<Run["events"][number], { kind: "tool" }>;

const OPENING = "Satu toko dari tiga sisi: pelanggan, pemilik, dan langkah Restu.";

const START: Record<Run["trigger"], string> = {
  customer_message: "Pesan pelanggan masuk. Restu membacanya sambil melihat keadaan toko.",
  owner_mission: "Satu perintah dari pemilik. Restu memecahnya menjadi beberapa langkah.",
  payment_event: "Kabar pembayaran masuk. Restu memastikannya ke penyedia, lalu mengurus kirimannya.",
  shipment_event: "Kabar dari kurir masuk. Restu mengurus kelanjutannya.",
  schedule: "Waktu tindak lanjutnya tiba. Restu memeriksa lagi pesanannya.",
};

// Yang diceritakan ke penonton selama satu alat dipakai tanpa perlu izin.
export const STEP: Record<string, string> = {
  update_plan: "Restu menyusun rencananya lebih dulu.",
  search_products: "Restu mengecek harga dan stok di basis data.",
  get_customer_context: "Restu melihat riwayat belanja pelanggan ini.",
  check_shipping_rates: "Restu memanggil API kurir untuk mengecek ongkir.",
  upsert_draft_order: "Restu menyusun pesanannya. Totalnya dihitung server, bukan AI.",
  apply_discount: "Diskonnya masih di dalam batas, jadi Restu langsung memberikannya.",
  create_payment_link: "Restu membuat tagihan lewat API pembayaran.",
  check_payment_status: "Restu bertanya ke penyedia pembayaran, apakah uangnya sudah masuk.",
  read_transfer_proof: "Restu membaca gambar buktinya. Gambar saja tidak cukup untuk menyatakan lunas.",
  confirm_payment_manually: "Restu mencatat pembayarannya sesuai keputusan pemilik.",
  book_courier: "Pesanannya sudah lunas. Restu memanggil API kurir untuk memesan penjemputan.",
  track_shipment: "Restu mengecek posisi paketnya ke kurir.",
  schedule_followup: "Restu mencatat pengingat untuk memeriksa pesanan ini lagi nanti.",
  issue_refund: "Restu mengembalikan dana lewat API pembayaran.",
  cancel_order: "Restu membatalkan pesanannya dan melepas stoknya.",
  query_orders: "Restu mencari pesanan yang cocok di basis data.",
  get_sales_summary: "Restu menghitung penjualannya langsung dari basis data.",
  create_document: "Restu menyusun dokumennya dari catatan toko. Angkanya dihitung server, bukan AI.",
  read_uploaded_file: "Restu membandingkan berkas stok dari pemilik dengan katalog.",
  adjust_stock: "Restu memperbarui stok sesuai berkas dari pemilik.",
  send_bulk_messages: "Restu mengirim pesan yang sudah direstui pemilik.",
  send_customer_message: "Restu membalas pelanggan.",
  ask_owner: "Restu bertanya kepada pemilik.",
  handover_to_human: "Restu menyerahkan percakapannya kepada pemilik.",
};

// Satu kalimat untuk penonton tentang yang sedang terjadi. Dibaca dari Jejak yang sama dengan yang tampil di layar.
// next: langkah Panduan yang sudah dipilih tetapi belum dimulai. Yang terakhir di Jejak milik langkah sebelumnya.
export function captionOf({ agent, activity, runs: [run] }: Pick<StageView, "agent" | "activity" | "runs">, next?: GuideStep): string {
  if (agent.isPaused) return agent.blownBecause ? pausedNote(agent) : "Pemilik menekan Jeda. Restu berhenti sebelum langkah berikutnya.";
  if (next) return next.scene;
  if (activity === "working" && run?.status !== "running") return "Ada yang baru masuk. Restu mulai bekerja.";
  if (!run) return OPENING;
  const calls = run.events.filter((event) => event.kind === "tool");
  if (run.status === "completed") return describeEnd(calls, countFailed(run.plan) > 0);
  if (run.status === "failed" || run.status === "cancelled") return `Restu berhenti karena ${run.error}.`;
  const latest = latestStep(calls);
  return latest ? describeStep(latest) : START[run.trigger];
}

// Yang sedang dikerjakan, selain itu yang terakhir. Dalam satu giliran bisa ada beberapa aksi, dan yang dilewati (SKIPPED) menunggu
// giliran berikutnya. Rencananya diperbarui di sela langkah lain, jadi hanya disebut selama belum ada langkah lain.
export function latestStep(calls: ToolEvent[]): ToolEvent | undefined {
  const told = calls.filter(({ name, problem }) => name !== "update_plan" && problem?.code !== "SKIPPED");
  return told.find(({ state }) => state === "running") ?? told.at(-1) ?? calls.at(-1);
}

// Yang kalimatnya di STEP baru benar sesudah aturannya memutuskan.
const NEEDS_DECISION = ["create_payment_link", "apply_discount", "issue_refund", "send_bulk_messages", "confirm_payment_manually", "book_courier", "cancel_order", "adjust_stock"];
export const isApproved = (approval: ToolEvent["approval"]) => approval?.status === "approved" || approval?.status === "edited_approved";

// Aksi yang ditolak aturan dan tidak diganti dengan yang boleh. Balasan yang ditahan sudah ditulis ulang oleh Restu, jadi tidak
// dihitung.
export function refusedIn(calls: ToolEvent[]): ToolEvent | undefined {
  const index = calls.findLastIndex(({ name, decision }) => decision?.kind === "DENY" && name !== "send_customer_message");
  return calls.slice(index + 1).some(({ name, state }) => NEEDS_DECISION.includes(name) && state === "done") ? undefined : calls[index];
}

export const isHandedOver = (calls: ToolEvent[]) => calls.some(({ name, state }) => name === "handover_to_human" && state === "done");

function describeStep({ name, sentence, decision, approval, isSimulated, state, problem }: ToolEvent): string {
  const reason = decision && decision.kind !== "ALLOW" ? forOwner(decision.reason) : "";
  if (state === "failed" && (approval ? isApproved(approval) : decision?.kind !== "DENY")) return describeFailure(sentence, problem?.code);
  if (state === "running" && !decision && !approval && NEEDS_DECISION.includes(name)) return `${sentence}: aturannya diperiksa dulu.`;
  if (approval) return describeApproval(approval, sentence, reason);
  if (decision?.kind === "DENY") return `${sentence}: ${inSentence(reason)} Aturan di server menolaknya.`;
  const step = STEP[name] ?? `${sentence}.`;
  return isSimulated ? `${step.slice(0, -1)} (simulasi).` : step;
}

function describeFailure(sentence: string, code?: string): string {
  if (code === "PROVIDER_UNCERTAIN") return `${sentence}: hasilnya belum pasti, jadi Restu tidak mengulanginya.`;
  if (code === "STALE") return `${sentence}: keadaannya sudah berubah, jadi tidak dijalankan.`;
  return `${sentence}: belum berhasil. Restu menyesuaikan langkahnya.`;
}

function describeApproval({ status, isQuestion, change }: NonNullable<ToolEvent["approval"]>, sentence: string, reason: string): string {
  switch (status) {
    case "pending":
      return isQuestion ? "Restu tidak menebak. Ia bertanya dulu kepada pemilik." : `${sentence}: ${inSentence(reason)} Restu berhenti dan minta izin.`;
    case "approved":
      return isQuestion ? "Pemilik menjawab. Restu melanjutkan." : "Pemilik menyetujui. Restu melanjutkan.";
    case "edited_approved":
      return `Pemilik mengubahnya jadi ${change}, lalu menyetujui. Restu melanjutkan.`;
    case "rejected":
      return "Pemilik menolak. Restu mengikuti keputusan itu.";
    default:
      return "Kartunya ditutup tanpa keputusan, jadi tidak ada yang dijalankan.";
  }
}

function describeEnd(calls: ToolEvent[], hasFailure: boolean): string {
  if (isHandedOver(calls)) return "Percakapannya sekarang dipegang pemilik. Restu diam di sana.";
  const asked = calls.findLast(({ approval }) => approval);
  const status = asked?.approval?.status;
  if (asked && isApproved(asked.approval)) {
    if (asked.state === "done") return "Selesai, dengan restu pemilik.";
    return asked.problem?.code === "PROVIDER_UNCERTAIN" ? "Selesai, tetapi hasil aksi yang direstui pemilik belum pasti." : "Selesai, tetapi aksi yang direstui pemilik belum berhasil.";
  }
  if (status === "rejected") return "Selesai, mengikuti keputusan pemilik.";
  if (status) return "Selesai. Aksi yang menunggu izin tidak jadi dijalankan.";
  const refused = refusedIn(calls);
  if (hasDoubtfulProof(calls)) return "Menurut penyedianya uangnya belum masuk. Gambar bukti saja tidak membuat pesanan lunas.";
  if (refused) return `Selesai. Aksi “${refused.label}” ditolak aturan di server, jadi tidak dijalankan.`;
  return hasFailure ? "Selesai, tetapi ada langkah yang belum berhasil." : "Selesai tanpa pemilik perlu turun tangan.";
}

const hasDoubtfulProof = (calls: ToolEvent[]) =>
  calls.some(({ name, state }) => name === "read_transfer_proof" && state === "done") &&
  calls.some(({ name, output }) => name === "check_payment_status" && (output as { payment?: string } | null)?.payment === "pending");

const inSentence = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
