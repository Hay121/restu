"use client";

import { Bot, CircleX, Hand, LoaderCircle, Stamp, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import type { StageView } from "@/agent/trace/stage";
import { formatClock } from "@/lib/time";
import { FileLinks } from "@/ui/file-links";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { isApproved, latestStep } from "./caption";

type Subject = { run: StageView["runs"][number] | undefined; activity: StageView["activity"]; chat: Pick<StageView["chat"][number], "sender">[] };
type Props = Subject & { onRetry: () => Promise<string | null> };
type NewsItem = { icon: LucideIcon; tone: string; title: string; text: string; time?: string };

// Kabar satu run: di percakapan yang dibuka, atau misi pemilik. "Coba lagi" hanya ada bila agen tidak akan mencobanya sendiri.
export function News({ onRetry, ...subject }: Props) {
  const { icon: Icon, tone, title, text, time } = newsOf(subject);
  const { isSending, problem, run } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);

  // Tombolnya hilang begitu agen mulai bekerja, jadi fokusnya dipindahkan ke judul kabarnya.
  async function retry() {
    if (await run(onRetry)) heading.current?.focus();
  }

  return (
    <div className="mt-3 rounded-m border border-garis bg-permukaan p-4 shadow-kartu @max-3xs:p-2">
      <h3 ref={heading} tabIndex={-1} className={`flex flex-wrap items-center gap-2 font-semibold ${tone}`}>
        <Icon size={20} strokeWidth={1.75} className="shrink-0" aria-hidden /> {title}
        {time && <span className="ml-auto text-xs font-normal text-tinta-2">{time}</span>}
      </h3>
      <p className="mt-1">{text}</p>
      {subject.run?.finishedAt && <FileLinks files={subject.run.files} />}
      {subject.activity === "stuck" && (
        <>
          <Problem text={problem} />
          <button
            type="button"
            aria-disabled={isSending}
            onClick={retry}
            className="mt-3 min-h-11 w-full cursor-pointer rounded-m border border-garis-kuat px-4 font-semibold hover:bg-manual-lembut aria-disabled:cursor-default aria-disabled:opacity-60"
          >
            {isSending ? "Mencoba lagi…" : "Coba lagi"}
          </button>
        </>
      )}
    </div>
  );
}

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
    const text = lastCall?.sentence ?? (run && !run.finishedAt ? run.goal : "Restu membaca pesan pelanggan.");
    if (activity === "stopping") return { icon: Hand, tone: "text-manual", title: "Sedang berhenti", text: `Tinggal menutup satu langkah: ${text}` };
    return { icon: LoaderCircle, tone: "text-agen", title: "Sedang dikerjakan", text };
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
  if (calls.some(({ approval, state }) => state === "done" && isApproved(approval))) {
    return { icon: Stamp, tone: "text-restu", title: "Selesai dengan restumu", text, time };
  }
  return { icon: Bot, tone: "text-agen", title: "Dikerjakan otomatis", text, time };
}
