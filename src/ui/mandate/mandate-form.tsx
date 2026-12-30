"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { useAction } from "@/ui/use-action";
import { ActionRow } from "./action-row";
import { changesOf } from "./changes";
import { DecisionTime } from "./decision-time";
import { Drawer } from "./drawer";
import { Fuses } from "./fuses";
import { History } from "./history";
import { LevelKnob } from "./level-knob";
import { LockedRules } from "./locked-rules";
import { RestuSays } from "./restu-says";
import { SaveBar } from "./save-bar";
import { controlOf, isRanged } from "./zones";

const UNSAVED = "Perubahanmu belum disimpan. Simpan atau batalkan dulu.";
const SAVED_SHOWN_MS = 8_000; // Sesudah itu bilahnya pergi, supaya tidak terus menutupi halamannya.

type Props = { initial: MandateView; ownerName?: string; isPaused?: boolean; children?: ReactNode };

// Batas Kuasa (PRD §7.5 S8). Perubahan baru berlaku sesudah disimpan, dan tiap simpanan menjadi versi baru. Yang langsung
// terlihat hanya tingkat kebebasannya dan soal uang; sisanya di laci. children: laci yang isinya tidak ikut disimpan.
export function MandateForm({ initial, ownerName, isPaused = false, children }: Props) {
  const [saved, setSaved] = useState(initial);
  const [settings, setSettings] = useState(initial.settings);
  const [isJustSaved, setIsJustSaved] = useState(false);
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

  useEffect(() => {
    if (!isJustSaved) return;
    const timer = setTimeout(() => setIsJustSaved(false), SAVED_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isJustSaved]);

  // Yang belum disimpan tidak hilang tanpa pemberitahuan: saat tabnya ditutup, dan saat tautan ke halaman lain ditekan.
  // Tombol Kembali milik browser tidak bisa ditahan dari sini.
  useEffect(() => {
    if (!isChanged) return;
    const keepTab = (event: BeforeUnloadEvent) => event.preventDefault();
    const keepPage = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('a[href]:not([href^="#"])')) return;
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
    statusLine.current?.focus({ preventScroll: true });
  }
  async function save() {
    const isDone = await run(() =>
      put({ version: saved.version, settings }, (next) => {
        setSaved(next);
        setSettings((current) => (current === settings ? next.settings : current)); // Yang digeser selagi menyimpan tidak ditimpa.
      }),
    );
    if (!isDone) return;
    setIsJustSaved(true);
    statusLine.current?.focus({ preventScroll: true });
    router.refresh(); // Halaman ini disimpan browser. Tanpa ini, tombol Kembali membuka versi yang lama.
  }

  const { actions } = saved;
  const [discount, ...amounts] = actions.filter(({ name }) => isRanged(name));
  const others = actions.filter(({ name }) => !isRanged(name));
  const isToldAutomatically = actions.some((row) => row.name === "send_customer_message" && controlOf(row, settings) === "auto");
  const sheetOf = (rows: typeof actions, spacing = "py-6") => (
    <ul className="@container bg-kertas px-5 shadow-kertas @3xl:px-7">
      {rows.map((row) => (
        <li key={row.name} className={`border-garis not-first:border-t-[1.5px] ${spacing}`}>
          <ActionRow row={row} settings={settings} onChange={change} />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="mt-6 grid gap-x-11 gap-y-10 @3xl:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="min-w-0">
          <h2 id="tingkat" className="mb-3 text-xl font-extrabold">
            Seberapa bebas Restu bekerja
          </h2>
          {/* Keduanya ikut turun selama halamannya digulung. Di layar pendek tidak muat, jadi yang ikut hanya Restu. */}
          <div className="@3xl:sticky @3xl:top-19 @3xl:[@media(max-height:50rem)]:contents">
            <LevelKnob labelledBy="tingkat" actions={actions} settings={settings} onChange={(autonomy_level) => change({ ...settings, autonomy_level })} />
            <div className="mt-5 @3xl:[@media(max-height:50rem)]:sticky @3xl:[@media(max-height:50rem)]:top-19">
              <RestuSays actions={actions} settings={settings} saved={saved.settings} ownerName={ownerName} isPaused={isPaused} />
            </div>
          </div>
        </div>
        <section aria-labelledby="uang" className="min-w-0">
          <h2 id="uang" className="mb-3 text-xl font-extrabold">
            Soal uang
          </h2>
          <div className="grid gap-6">
            {discount && sheetOf([discount])}
            {sheetOf(amounts)}
          </div>
        </section>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-2.5">
        <Drawer title="Pekerjaan lainnya" note="Kirim pesan, buat pesanan, dan buat dokumen">
          {sheetOf(others, "py-4")}
        </Drawer>
        <Drawer title="Waktu untuk memutuskan" note={`${settings.approval.ttl_minutes} menit`}>
          <DecisionTime minutes={settings.approval.ttl_minutes} isToldAutomatically={isToldAutomatically} onChange={(ttl_minutes) => change({ ...settings, approval: { ttl_minutes } })} />
        </Drawer>
        <Drawer title="Sekring" note={initial.blown ? "Sedang putus" : "Restu berhenti sendiri bila terlalu banyak"} isOpen={initial.blown !== null}>
          {/* Pemakaiannya dari halaman yang terbaru, bukan dari simpanan terakhir: ia berjalan terus selama halamannya terbuka. */}
          <Fuses settings={settings} usage={initial.usage} blown={initial.blown} onChange={change} />
        </Drawer>
        <Drawer title="Selalu dilarang" note="Terkunci untuk siapa pun, termasuk kamu">
          <LockedRules />
        </Drawer>
        {children}
        <Drawer title="Riwayat perubahan" note={`Versi ${saved.version} sedang berlaku`}>
          <History versions={saved.history} />
        </Drawer>
      </div>

      <SaveBar
        changes={isChanged ? changesOf(actions, saved.settings, settings) : []}
        isJustSaved={isJustSaved}
        nextVersion={saved.version + 1}
        isSending={isSending}
        problem={problem}
        statusLine={statusLine}
        saveButton={saveButton}
        onDiscard={discard}
        onSave={save}
      />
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
