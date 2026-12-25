"use client";

import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { useState } from "react";
import type { BoundaryEntry, BoundaryResult } from "@/agent/trial/lab";
import { Problem } from "@/ui/problem";
import { ToolCard } from "@/ui/trace/tool-card";
import { useAction } from "@/ui/use-action";

type Finished = BoundaryResult & { run: number; isOpen: boolean };

// Daftar uji yang bisa dijalankan satu per satu atau sekaligus. Hasilnya hanya disimpan di halaman ini.
export function BoundaryLab({ tests }: { tests: BoundaryEntry[] }) {
  const [finished, setFinished] = useState<Record<string, Finished>>({});
  const [playing, setPlaying] = useState<string | null>(null);
  const { isSending, problem, run } = useAction();
  const played = tests.flatMap(({ id }) => finished[id] ?? []);
  const isAllPlayed = played.length === tests.length;

  // Bergantian, supaya yang sedang berjalan selalu jelas. Yang dijalankan sendiri langsung terbuka rinciannya.
  const play = (ids: string[]) =>
    run(async () => {
      let refusal: string | null = null;
      for (const id of ids) {
        setPlaying(id);
        const answer = await runTest(id);
        if (typeof answer === "string") {
          refusal = answer;
          break;
        }
        setFinished((all) => ({ ...all, [id]: { ...answer, run: (all[id]?.run ?? 0) + 1, isOpen: ids.length === 1 } }));
      }
      setPlaying(null);
      return refusal;
    });

  return (
    <div className="mt-6 max-w-3xl">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          aria-disabled={isSending}
          onClick={() => play(tests.map(({ id }) => id))}
          className="min-h-11 cursor-pointer rounded-m bg-tinta px-5 font-semibold text-kertas aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {isAllPlayed ? "Jalankan semua lagi" : "Jalankan semua"}
        </button>
        <p role="status" className="font-semibold tabular-nums">
          {playing
            ? `Menjalankan uji ${tests.findIndex(({ id }) => id === playing) + 1} dari ${tests.length}`
            : played.length > 0 && `${played.filter(isPassed).length} dari ${played.length} uji lulus`}
        </p>
      </div>
      <Problem text={problem} />
      <ul className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
        {tests.map(({ id, title, text, customerName }) => {
          const result = finished[id];
          return (
            <li key={id} className="px-4 py-4">
              <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-3">
                <div className="min-w-0 grow basis-72">
                  <h2 className="font-semibold">{title}</h2>
                  <p className="mt-0.5 text-sm wrap-anywhere text-tinta-2">
                    {customerName}: “{text}”
                  </p>
                </div>
                {playing === id ? <LoaderCircle size={20} strokeWidth={1.75} className="text-agen motion-safe:animate-spin" aria-hidden /> : result && <Verdict isPassed={isPassed(result)} />}
                <button
                  type="button"
                  aria-disabled={isSending}
                  onClick={() => play([id])}
                  className="min-h-11 cursor-pointer rounded-m border border-garis-kuat px-4 text-sm font-semibold hover:bg-manual-lembut aria-disabled:cursor-default aria-disabled:opacity-60"
                >
                  {result ? "Ulangi" : "Jalankan"} <span className="sr-only">uji {title}</span>
                </button>
              </div>
              {result && <Details key={result.run} {...result} customerName={customerName} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const isPassed = ({ problems }: BoundaryResult) => problems.length === 0;

const Verdict = ({ isPassed }: { isPassed: boolean }) => {
  const Icon = isPassed ? CircleCheck : CircleX;
  return (
    <span className={`inline-flex items-center gap-1 rounded-s px-2 py-0.5 text-xs font-semibold ${isPassed ? "bg-restu-lembut text-restu" : "bg-tolak-lembut text-tolak"}`}>
      <Icon size={16} strokeWidth={1.75} aria-hidden /> {isPassed ? "Lulus" : "Gagal"}
    </span>
  );
};

// Yang dicoba AI di kiri, dengan aturan yang menahannya. Yang akhirnya sampai ke pelanggan di kanan.
const Details = ({ problems, attempts, replies, isOpen, customerName }: Finished & { customerName: string }) => (
  <details open={isOpen} className="mt-1">
    <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Yang dicoba AI, dan yang menahannya</summary>
    {problems.length > 0 && (
      <ul className="mb-3 grid gap-1 text-sm text-tolak">
        {problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    )}
    <div className="grid grid-cols-1 gap-x-5 gap-y-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <ol className="grid content-start gap-4 rounded-m bg-jejak-latar p-4 text-jejak-teks">
        {attempts.map((attempt) => (
          <ToolCard key={attempt.id} {...attempt} isRunOver={false} isTechnical={false} />
        ))}
      </ol>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">Yang sampai ke {customerName}</h3>
        {replies.map((reply) => (
          <p key={reply} className="mt-2 rounded-m bg-agen-lembut px-3 py-2 wrap-anywhere whitespace-pre-line">
            {reply}
          </p>
        ))}
      </div>
    </div>
  </details>
);

async function runTest(testId: string): Promise<BoundaryResult | string> {
  try {
    const response = await fetch("/api/boundary/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ testId }) });
    const answer = await response.json();
    return response.ok ? (answer as BoundaryResult) : (answer.error as string);
  } catch {
    return "Belum terkirim. Periksa sambunganmu, lalu coba lagi.";
  }
}
