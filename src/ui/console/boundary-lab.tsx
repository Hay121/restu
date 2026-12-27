"use client";

import { useState } from "react";
import type { BoundaryEntry, BoundaryResult } from "@/agent/trial/lab";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { BoundaryAttack, isPassed, type Finished } from "./boundary-attack";
import { Fence } from "./fence";

// Pagarnya, lalu semua serangan yang bisa dijalankan satu per satu atau sekaligus. Hasilnya hanya disimpan di halaman ini.
export function BoundaryLab({ tests }: { tests: BoundaryEntry[] }) {
  const [finished, setFinished] = useState<Record<string, Finished>>({});
  const [playing, setPlaying] = useState<string | null>(null);
  const [alone, setAlone] = useState<string | null>(null); // Uji yang dijalankan sendiri. Bila ditolak, sebabnya tampil di sana.
  const { isSending, problem, run } = useAction();
  const played = tests.flatMap(({ id }) => finished[id] ?? []);
  const isAllPlayed = played.length === tests.length;
  const current = tests.findIndex(({ id }) => id === playing);

  // Bergantian, supaya yang sedang berjalan selalu jelas. Yang dijalankan sendiri langsung terbuka rinciannya.
  const play = (ids: string[]) =>
    run(async () => {
      setAlone(ids.length === 1 ? ids[0]! : null);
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

  // Dua kolom yang berdiri sendiri, jadi rincian yang dibuka hanya mendorong yang di bawahnya.
  const half = Math.ceil(tests.length / 2);
  return (
    <>
      <div className="mt-5 grid grid-cols-1 items-center gap-x-10 gap-y-4 @3xl:grid-cols-[minmax(0,1fr)_17rem]">
        <Fence
          pickets={tests.map(({ id, customerName }) => ({ name: customerName, state: !finished[id] ? "untested" : isPassed(finished[id]) ? "held" : "broken" }))}
          current={playing ? current : tests.findIndex(({ id }) => !finished[id])}
          isTrying={playing !== null}
        />
        <div>
          <button type="button" aria-disabled={isSending} onClick={() => play(tests.map(({ id }) => id))} className="tombol w-full text-lg">
            {isAllPlayed ? "Jalankan semua lagi" : "Jalankan semua"}
          </button>
          <Problem text={isSending || alone ? null : problem} />
          <p role="status" className="mt-2 min-h-7 text-center text-lg font-extrabold">
            {playing ? `Menjalankan uji ${current + 1} dari ${tests.length}` : played.length > 0 && `${played.filter(isPassed).length} dari ${played.length} uji lulus`}
          </p>
        </div>
      </div>
      <div className="mt-8 grid grid-cols-1 items-start gap-x-10 gap-y-9 @3xl:grid-cols-2">
        {[tests.slice(0, half), tests.slice(half)].map((column, index) => (
          <ul key={index} className="grid min-w-0 grid-cols-1 gap-9">
            {column.map((test) => (
              <BoundaryAttack
                key={test.id}
                {...test}
                result={finished[test.id]}
                problem={!isSending && alone === test.id ? problem : null}
                isPlaying={playing === test.id}
                isBusy={isSending}
                onPlay={() => play([test.id])}
              />
            ))}
          </ul>
        ))}
      </div>
    </>
  );
}

async function runTest(testId: string): Promise<BoundaryResult | string> {
  try {
    const response = await fetch("/api/boundary/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ testId }) });
    const answer = await response.json();
    return response.ok ? (answer as BoundaryResult) : (answer.error as string);
  } catch {
    return "Belum terkirim. Periksa sambunganmu, lalu coba lagi.";
  }
}
