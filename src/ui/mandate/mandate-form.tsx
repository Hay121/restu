"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { ActionRow } from "./action-row";
import { Fuses } from "./fuses";
import { History } from "./history";
import { LevelPicker } from "./level-picker";
import { LockedRules } from "./locked-rules";
import { Slider } from "./slider";
import { controlOf } from "./zones";

const UNSAVED = "Perubahanmu belum disimpan. Simpan atau batalkan dulu.";
const BUTTON = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-m px-4 font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";

// Batas Kuasa (PRD §7.5 S8). Perubahan baru berlaku sesudah disimpan, dan tiap simpanan menjadi versi baru.
// children: bagian yang tidak ikut disimpan bersama batasnya.
export function MandateForm({ initial, children }: { initial: MandateView; children?: ReactNode }) {
  const [saved, setSaved] = useState(initial);
  const [settings, setSettings] = useState(initial.settings);
  const [openedVersion] = useState(initial.version);
  const { isSending, problem, setProblem, run } = useAction();
  const router = useRouter();
  const statusLine = useRef<HTMLParagraphElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const isChanged = JSON.stringify(settings) !== JSON.stringify(saved.settings);
  // Versinya juga bisa naik dari luar halaman ini, lewat usulan yang disetujui di kartunya. Yang belum disimpan tidak ditimpa.
  if (initial.version > saved.version && !isChanged) {
    setSaved(initial);
    setSettings(initial.settings);
  }

  // Yang belum disimpan tidak hilang tanpa pemberitahuan: saat tabnya ditutup, dan saat tautan mana pun di halaman ini
  // ditekan. Tombol Kembali milik browser tidak bisa ditahan dari sini.
  useEffect(() => {
    if (!isChanged) return;
    const keepTab = (event: BeforeUnloadEvent) => event.preventDefault();
    const keepPage = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("a[href]")) return;
      event.preventDefault();
      setProblem(UNSAVED);
      saveButton.current?.focus();
    };
    window.addEventListener("beforeunload", keepTab);
    document.addEventListener("click", keepPage, true);
    return () => {
      window.removeEventListener("beforeunload", keepTab);
      document.removeEventListener("click", keepPage, true);
    };
  }, [isChanged, setProblem]);

  function change(next: OwnerSettings) {
    setSettings(next);
    setProblem(null);
  }
  // Kedua tombolnya hilang begitu tidak ada lagi yang berubah, jadi fokusnya dipindahkan ke kalimat keadaannya.
  function discard() {
    change(saved.settings);
    statusLine.current?.focus();
  }
  async function save() {
    const isDone = await run(() =>
      put({ version: saved.version, settings }, (next) => {
        setSaved(next);
        setSettings((current) => (current === settings ? next.settings : current)); // Yang digeser selagi menyimpan tidak ditimpa.
      }),
    );
    if (!isDone) return;
    statusLine.current?.focus();
    router.refresh(); // Halaman ini disimpan browser. Tanpa ini, tombol Kembali membuka versi yang lama.
  }

  const isSaved = saved.version > openedVersion;
  const status = isChanged ? "Belum berlaku sebelum disimpan." : isSaved ? `Versi ${saved.version} tersimpan, berlaku mulai langkah Restu berikutnya.` : "";
  const isToldAutomatically = saved.actions.some((row) => row.name === "send_customer_message" && controlOf(row, settings) === "auto");

  return (
    <>
      <Link href="/demo" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Kembali ke Panggung Demo
      </Link>
      <h1 className="mt-4 text-2xl font-bold md:text-3xl">Batas Kuasa</h1>
      <p className="mt-2 max-w-2xl text-lg text-tinta-2">Kamu yang menentukan apa yang boleh dikerjakan Restu sendiri, apa yang harus ia tanyakan dulu, dan apa yang dilarang.</p>

      <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-12 @3xl:grid-cols-[minmax(0,1fr)_20rem]">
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
            <p>Lewat dari itu, aksinya batal dengan aman{isToldAutomatically ? " dan pelanggan dikabari" : ""}.</p>
          </section>

          <Fuses settings={settings} saved={saved} onChange={change} />
        </div>
        <div className="grid min-w-0 grid-cols-1 content-start gap-12">
          <LockedRules />
          {children}
          <History versions={saved.history} />
        </div>
      </div>

      {/* Muncul begitu ada yang diubah. Tempat kalimatnya selalu ada, supaya pembaca layar membacakan isinya. */}
      <div className={`sticky bottom-(--dasar-lekat) z-10 -mx-5 mt-12 px-5 ${status ? "border-t border-garis-kuat bg-kertas py-3" : ""}`}>
        <div className="flex flex-wrap items-center gap-2">
          <p ref={statusLine} tabIndex={-1} role="status" className="grow font-semibold max-sm:basis-full">
            {status}
          </p>
          {isChanged && (
            <>
              <button type="button" onClick={discard} className={`${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut max-sm:grow`}>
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
