"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { ActionRow } from "./action-row";
import { Fuses } from "./fuses";
import { History } from "./history";
import { LevelPicker } from "./level-picker";
import { LockedRules } from "./locked-rules";
import { Slider } from "./slider";

const BUTTON = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-m px-4 font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";

// Batas Kuasa (PRD §7.5 S8). Perubahan baru berlaku sesudah disimpan, dan tiap simpanan menjadi versi baru.
export function MandateForm({ initial }: { initial: MandateView }) {
  const [saved, setSaved] = useState(initial);
  const [settings, setSettings] = useState(initial.settings);
  const { isSending, problem, setProblem, run } = useAction();
  const saveButton = useRef<HTMLButtonElement>(null);
  const isChanged = JSON.stringify(settings) !== JSON.stringify(saved.settings);

  useEffect(() => {
    if (!isChanged) return;
    const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", askFirst);
    return () => window.removeEventListener("beforeunload", askFirst);
  }, [isChanged]);

  function show(next: MandateView) {
    setSaved(next);
    setSettings(next.settings);
  }
  function change(next: OwnerSettings) {
    setSettings(next);
    setProblem(null);
  }
  const save = () => run(() => put({ version: saved.version, settings }, show));

  // Yang belum disimpan tidak hilang tanpa pemberitahuan.
  function handleLeave(event: { preventDefault: () => void }) {
    if (!isChanged) return;
    event.preventDefault();
    setProblem("Perubahanmu belum disimpan. Simpan atau batalkan dulu.");
    saveButton.current?.focus();
  }

  const isSaved = saved.version > initial.version;
  const status = isChanged ? "Belum berlaku sebelum disimpan." : isSaved ? `Versi ${saved.version} tersimpan, berlaku mulai langkah Restu berikutnya.` : "";

  return (
    <>
      <Link href="/demo" onNavigate={handleLeave} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Kembali ke Panggung Demo
      </Link>
      <h1 className="mt-4 text-2xl font-bold md:text-3xl">Batas Kuasa</h1>
      <p className="mt-2 max-w-2xl text-lg text-tinta-2">Kamu yang menentukan apa yang boleh dikerjakan Restu sendiri, apa yang harus ia tanyakan dulu, dan apa yang dilarang.</p>

      <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 grid-cols-1 gap-12">
          <LevelPicker actions={saved.actions} settings={settings} onChange={(autonomy_level) => change({ ...settings, autonomy_level })} />

          <section aria-labelledby="aksi">
            <h2 id="aksi" className="text-xl font-bold">
              Batas tiap aksi
            </h2>
            <ul className="mt-4">
              {saved.actions.map((row) => (
                <ActionRow key={row.name} row={row} settings={settings} saved={saved.settings} onChange={change} />
              ))}
            </ul>
          </section>

          <section aria-labelledby="waktu">
            <h2 id="waktu" className="mb-2 text-xl font-bold">
              Waktu untuk memutuskan
            </h2>
            <Slider
              label="Kartu Restu berlaku"
              value={settings.approval.ttl_minutes}
              saved={saved.settings.approval.ttl_minutes}
              min={1}
              max={60}
              step={1}
              format={(minutes) => `${minutes} menit`}
              onChange={(ttl_minutes) => change({ ...settings, approval: { ttl_minutes } })}
            />
            <p>Lewat dari itu, aksinya batal dengan aman dan pelanggan dikabari.</p>
          </section>

          <Fuses settings={settings} saved={saved} onChange={change} />
        </div>
        <div className="grid min-w-0 grid-cols-1 content-start gap-12">
          <LockedRules />
          <History versions={saved.history} />
        </div>
      </div>

      {/* Muncul begitu ada yang diubah. Tempat kalimatnya selalu ada, supaya pembaca layar membacakan isinya. */}
      <div className={`sticky bottom-0 z-10 -mx-5 mt-12 px-5 ${status ? "border-t border-garis-kuat bg-kertas py-3" : ""}`}>
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="grow font-semibold max-sm:basis-full">
            {status}
          </p>
          {isChanged && (
            <>
              <button type="button" onClick={() => change(saved.settings)} className={`${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut max-sm:grow`}>
                Batalkan
              </button>
              <button ref={saveButton} type="button" aria-disabled={isSending} onClick={save} className={`${BUTTON} bg-tinta text-kertas max-sm:grow`}>
                {isSending ? "Menyimpan…" : `Simpan sebagai versi ${saved.version + 1}`}
              </button>
            </>
          )}
        </div>
        <Problem text={problem} />
      </div>
    </>
  );
}

async function put(body: object, onSaved: (view: MandateView) => void): Promise<string | null> {
  try {
    const response = await fetch("/api/mandate", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const answer = await response.json();
    if (!response.ok) return answer.error;
    onSaved(answer);
    return null;
  } catch {
    return "Belum tersimpan. Periksa sambunganmu, lalu coba lagi.";
  }
}
