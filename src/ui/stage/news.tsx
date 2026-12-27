"use client";

import { CircleX, Hand, LoaderCircle, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import type { StageView } from "@/agent/trace/stage";
import { formatClock } from "@/lib/time";
import { Barrier } from "@/ui/barrier";
import { CONTROL, type Control } from "@/ui/control";
import { FileLinks } from "@/ui/file-links";
import { Problem } from "@/ui/problem";
import { Prose } from "@/ui/prose";
import { forOwner } from "@/ui/trace/for-owner";
import { countFailed } from "@/ui/trace/plan";
import { refusedIn } from "@/ui/trace/refused";
import { tellProgress } from "@/ui/trace/run";
import { Unbroken } from "@/ui/unbroken";
import { useAction } from "@/ui/use-action";
import { isApproved, isHandedOver, latestStep } from "./caption";

type Call = NonNullable<ReturnType<typeof refusedIn>>;
type Subject = { run: StageView["runs"][number] | undefined; activity: StageView["activity"]; chat: Pick<StageView["chat"][number], "sender">[] };
type Props = Subject & { customerName: string; onRetry: () => Promise<string | null> };
type NewsItem = { icon: LucideIcon; tone: string; title: string; text: string; time?: string; held?: string };

// Kabar satu run: di percakapan yang dibuka, atau misi pemilik. "Coba lagi" hanya ada bila agen tidak akan mencobanya sendiri.
// held: permintaan pelanggan yang ditahan aturan, beserta aturannya.
export function News({ customerName, onRetry, ...subject }: Props) {
  const { icon: Icon, tone, title, text, time, held } = newsOf(subject);
  const { isSending, problem, run } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);

  // Tombolnya hilang begitu agen mulai bekerja, jadi fokusnya dipindahkan ke judul kabarnya.
  async function retry() {
    if (await run(onRetry)) heading.current?.focus();
  }

  return (
    <div className="bg-arsip px-5 py-4 shadow-kertas @max-3xs:px-3">
      <h3 ref={heading} tabIndex={-1} className={`flex flex-wrap items-center gap-x-2 text-sm font-extrabold ${tone}`}>
        <Icon size={18} strokeWidth={2.1} className={`shrink-0 ${Icon === LoaderCircle ? "motion-safe:animate-spin" : ""}`} aria-hidden /> {title}
        {time && <span className="ml-auto font-semibold text-arsip-teks tabular-nums">{time}</span>}
      </h3>
      {held && (
        <Barrier name={customerName}>
          <Unbroken text={held} />
        </Barrier>
      )}
      {text && <Prose text={text} className={held ? "mt-3" : "mt-1"} />}
      {subject.run?.finishedAt && <FileLinks files={subject.run.files} />}
      {subject.activity === "stuck" && (
        <>
          <Problem text={problem} />
          <button type="button" aria-disabled={isSending} onClick={retry} className="tombol mt-3 w-full">
            {isSending ? "Mencoba lagi…" : "Coba lagi"}
          </button>
        </>
      )}
    </div>
  );
}

const tellRefusal = ({ sentence, decision }: Call) => `${sentence}. ${decision?.kind === "DENY" ? forOwner(decision.reason) : ""}`;

// Warna dan ikon siapa yang memegang kendalinya, sama dengan di Jejak.
const lookOf = (control: Control) => ({ icon: CONTROL[control].icon, tone: CONTROL[control].text });

function newsOf({ run, activity, chat }: Subject): NewsItem {
  const calls = run?.events.filter((event) => event.kind === "tool") ?? [];
  // Kabar ini ditulis saat agen selesai. Jamnya menunjukkan apa saja yang terjadi sesudahnya, misalnya pembayaran.
  const time = run?.finishedAt ? formatClock(new Date(run.finishedAt)) : undefined;
  if (activity === "stuck" && (!run || run.status === "completed")) {
    // Run yang selesai pun bisa meninggalkan pesanan lunas tanpa kurir, misalnya karena pemilik menundanya.
    const text = run ? `Pesanannya sudah lunas, tetapi kurirnya belum dipesan. ${run.summary ?? ""}` : "Restu berhenti sebelum selesai.";
    return { icon: Hand, tone: "text-manual", title: "Belum selesai", text, time };
  }
  if (!run || activity === "working" || activity === "stopping") {
    const lastCall = run?.finishedAt ? undefined : latestStep(calls);
    const isPlanning = activity === "working" && run?.trigger === "owner_mission"; // Perintahnya sendiri sudah tertulis di atasnya.
    const text = lastCall?.sentence ?? (isPlanning ? "Restu menyusun rencananya." : run && !run.finishedAt ? run.goal : "Restu membaca pesan pelanggan.");
    if (lastCall?.decision?.kind === "DENY") {
      const refusal = tellRefusal(lastCall);
      const isRequest = run?.trigger === "customer_message" && lastCall.name !== "send_customer_message"; // Balasannya tulisan Restu, bukan permintaan pelanggan.
      return { ...lookOf("deny"), title: "Dilarang aturan", ...(isRequest ? { text: "", held: refusal } : { text: refusal }) };
    }
    if (activity === "stopping") return { icon: Hand, tone: "text-manual", title: "Sedang berhenti", text: `Tinggal menutup satu langkah: ${text}` };
    return { icon: LoaderCircle, tone: "text-agen", title: "Sedang dikerjakan", text: lastCall ? tellProgress({ sentence: text, isRunning: lastCall.state === "running" }) : text };
  }

  if (run.status === "failed" || run.status === "cancelled") {
    // Yang dikabari hanya pelanggan yang run-nya gagal atau kartunya habis waktu. Yang dihentikan pemilik tidak.
    const isExpired = run.trigger === "customer_message" && calls.some(({ approval }) => approval?.status === "expired");
    const isTold = (run.status === "failed" || isExpired) && run.trigger !== "schedule" && chat.at(-1)?.sender === "system";
    const next = run.trigger === "owner_mission" ? " Kirim lagi perintahnya kalau masih perlu." : isTold ? " Pelanggan sudah diberi tahu." : "";
    const text = `Restu berhenti karena ${run.error}.${next}`;
    if (run.status === "failed") return { icon: CircleX, tone: "text-tinta", title: "Belum berhasil", text, time };
    return { icon: Hand, tone: "text-manual", title: "Dihentikan", text, time };
  }
  const text = run.summary || "Pekerjaannya sudah selesai.";
  if (isHandedOver(calls)) return { ...lookOf("manual"), title: "Diserahkan ke kamu", text, time };
  const refused = refusedIn(calls);
  if (countFailed(run.plan) > 0 && !refused) return { icon: CircleX, tone: "text-tinta", title: "Ada yang belum berhasil", text, time };
  if (calls.some(({ approval, state }) => state === "done" && isApproved(approval))) return { ...lookOf("blessed"), title: "Selesai dengan restumu", text, time };
  if (refused) return { ...lookOf("deny"), title: "Dilarang aturan", text, time, held: run.trigger === "customer_message" ? tellRefusal(refused) : undefined };
  return { ...lookOf("auto"), title: "Dikerjakan otomatis", text, time };
}
