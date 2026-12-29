"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { GuideStep, MissionTemplate } from "@/domain/demo/scenarios";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { AgentSwitch } from "./agent-switch";
import { captionOf } from "./caption";
import { Desk } from "./desk";
import { Guide } from "./guide";
import { StagePanels, type Tab } from "./panels";
import { Phone } from "./phone";
import { StageMenu } from "./stage-menu";
import { StoreLists } from "./store-lists";
import { StoreStrip } from "./store-strip";
import { TracePanel } from "./trace-panel";
import { liveStepOf, obstacleOf, phaseOf, useGuide } from "./use-guide";
import { useStage } from "./use-stage";

type Props = {
  initial: StageView;
  storeName: string;
  ownerName: string;
  isShared: boolean; // Toko bersama juri.
  guide: GuideStep[];
  missions: readonly MissionTemplate[];
  isPresenting?: boolean; // Mode Presentasi: satu kalimat besar menjelaskan yang sedang terjadi.
  about?: string; // Toko mana yang dibuka, dan sampai kapan.
  header: React.ReactNode; // Lambang di ujung kiri bilah atas.
  children: React.ReactNode; // Pemberitahuan di puncak halaman.
};

// Yang sedang ditulis untuk satu pelanggan.
type Draft = { text: string; hasProof: boolean };
const EMPTY: Draft = { text: "", hasProof: false };

const WIDTH = "mx-auto w-full max-w-[90rem] px-5 lg:px-7";

const hasStarted = ({ conversation, runs, approvals, guideDone }: StageView) => conversation !== null || runs.length + approvals.length + guideDone.length > 0;

// Panggung Demo (PRD §7.9): pelanggan, pemilik, dan agen dalam satu bingkai. Di ponsel menjadi tiga tab.
export function Stage({ initial, storeName, ownerName, isShared, guide, missions, isPresenting = false, about = "", header, children }: Props) {
  const { stage, problem, sendProblem, isLoading, isSlow, send, act, open } = useStage(initial);
  const pausing = useAction();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}); // Menurut pelanggannya.
  const [command, setCommand] = useState(""); // Perintah misi yang sedang ditulis pemilik.
  const [outgoing, setOutgoing] = useState<{ customerId: string; text: string } | null>(null); // Pesan yang belum dijawab server.
  const [ordersWanted, setOrdersWanted] = useState<object | null>(null); // Objek baru tiap kali Panduan meminta pesanannya dibuka.
  const [tab, setTab] = useState<Tab>("phone");
  const [isUntouched, setUntouched] = useState(true); // Belum ada yang terjadi sejak tokonya dibuat, dan belum ada yang dipilih di sisi pemiliknya.
  const [toldProblem, setToldProblem] = useState(sendProblem);
  const sendButton = useRef<HTMLButtonElement>(null);
  const commandButton = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const { customerId, agent, conversation, chat, contents } = stage;
  const { customers } = contents;
  const customerName = customers.find((customer) => customer.id === customerId)?.name ?? "";
  const draft = drafts[customerId] ?? EMPTY;
  const setDraft = (id: string, change: (typed: Draft) => Partial<Draft>) => setDrafts((current) => ({ ...current, [id]: { ...EMPTY, ...current[id], ...change(current[id] ?? EMPTY) } }));
  // Selama pesanannya belum terbaca, lampirannya dipertahankan. Server yang memastikan tagihannya memang ada.
  const canAttach = isLoading || stage.canAttachProof;
  const hasProof = draft.hasProof && canAttach;

  // Sebab gagalnya tampil di ponselnya. Yang sudah pindah pelanggan tidak ditarik kembali.
  if (sendProblem !== toldProblem) {
    setToldProblem(sendProblem);
    if (sendProblem?.customerId === customerId) setTab("phone");
  }

  // Sekali hilang, cara mainnya tidak muncul lagi, walau yang dibuka berikutnya pelanggan yang belum pernah menulis.
  if (isUntouched && hasStarted(stage)) setUntouched(false);

  // Hanya mengisi teksnya, lalu membawa pengunjung ke tombol Kirim. Yang menekan tetap pengunjung.
  function prepare({ customer, text, hasProof: withProof = false }: GuideStep) {
    const id = customers.find(({ name }) => name === customer)?.id ?? customerId;
    open(id);
    if (!customer || !text) setUntouched(false); // Yang dibutuhkan langkahnya ada di meja: kotak perintah atau pesanannya.
    if (!text) {
      setOrdersWanted({});
      return openTab("desk");
    }
    const isMission = !customer;
    if (isMission) setCommand(text);
    else setDraft(id, () => ({ text, hasProof: withProof }));
    setTab(isMission ? "desk" : "phone");
    const button = isMission ? commandButton : sendButton; // Kotak perintahnya bisa baru muncul sesudah ini.
    requestAnimationFrame(() => {
      button.current?.focus({ preventScroll: true });
      button.current?.form?.scrollIntoView({ block: "nearest" });
    });
  }

  // Selama belum dijawab server, pesannya belum masuk, jadi teksnya masih dianggap ada di kotaknya. Langkah tanpa teks tidak
  // punya yang harus diisi.
  function isFilled({ customer, text }: GuideStep) {
    if (!text) return true;
    if (!customer) return command.trim() !== "";
    const id = customers.find(({ name }) => name === customer)?.id ?? "";
    return outgoing?.customerId === id || (drafts[id] ?? EMPTY).text.trim() !== "";
  }

  const offer = useGuide(guide, stage.guideDone, prepare, (step) => phaseOf(stage, step, customerName, { isLoading, isFilled: isFilled(step) }));
  // Contoh pesan untuk pelanggan ini, selama ada langkahnya yang belum dicoba.
  const example = guide.find(({ number, customer, text }) => customer === customerName && text && !stage.guideDone.includes(number));

  // Halamannya ikut kembali ke panggungnya bila pengunjung sedang melihat isi toko di bawahnya.
  function openTab(next: Tab) {
    setTab(next);
    frame.current?.scrollIntoView({ block: "start" });
  }

  // Kotaknya langsung kosong supaya bisa dipakai lagi. Bila gagal, isinya kembali di atas ketikan yang baru.
  async function sendDraft() {
    setDraft(customerId, () => EMPTY);
    setOutgoing({ customerId, text: draft.text });
    if (!(await send(draft.text, hasProof))) setDraft(customerId, (typed) => ({ text: typed.text ? `${draft.text}\n${typed.text}` : draft.text, hasProof: hasProof || typed.hasProof }));
    setOutgoing(null);
  }

  const panels: Record<Tab, React.ReactNode> = {
    phone: (
      <Phone
        storeName={storeName}
        customerName={customerName}
        chat={chat}
        isTakenOver={conversation?.isTakenOver === true}
        isPaused={agent.isPaused}
        activity={stage.activity}
        isLoading={isLoading}
        isSlow={isSlow}
        problem={sendProblem?.customerId === customerId ? sendProblem.text : null}
        sendRef={sendButton}
        draft={draft.text}
        onDraft={(text) => setDraft(customerId, () => ({ text }))}
        onSend={sendDraft}
        isSending={outgoing !== null}
        outgoing={outgoing?.customerId === customerId ? outgoing.text : null}
        proof={hasProof ? "attached" : stage.canAttachProof ? "available" : "unavailable"}
        onProof={(isAttached) => setDraft(customerId, () => ({ hasProof: isAttached }))}
        emptyHint={offer.isPicked && draft.text === offer.step?.text ? "Teksnya sudah siap di bawah. Tinggal tekan tombol kirim." : undefined}
        example={example?.text && !draft.text ? { text: example.text, onUse: () => offer.pick(example) } : undefined}
        role={{ customers, customerId, cast: [...new Set(guide.flatMap(({ customer }) => customer ?? []))], onPick: open }}
      />
    ),
    desk: (
      <Desk
        stage={stage}
        ownerName={ownerName}
        customerName={customerName}
        isLoading={isLoading}
        act={act}
        onOpenChat={(id) => {
          open(id);
          openTab("phone");
        }}
        ordersWanted={ordersWanted}
        isGuideDone={!isShared && guide.every(({ number }) => stage.guideDone.includes(number))}
        isNew={isUntouched && !agent.isPaused}
        mission={{ templates: missions, text: command, onText: setCommand, sendRef: commandButton }}
      />
    ),
    trace: <TracePanel {...stage} isLoading={isLoading} isHeld={agent.isPaused && stage.activity === "idle" && conversation?.isTakenOver === false && !conversation.isBlocked && conversation.unanswered.length > 0} />,
  };

  return (
    <>
      {/* Tepat satu layar, jadi semuanya terlihat dalam satu bingkai. Tinggi terkecilnya bertambah lebih cepat daripada
          hurufnya, supaya panelnya tetap kebagian tempat saat hurufnya dibesarkan. */}
      <div ref={frame} className="flex h-dvh min-h-[calc(70rem-600px)] flex-col lg:max-h-240 lg:min-h-160">
        {children}
        <div className={`${WIDTH} flex min-h-0 flex-1 flex-col lg:pb-5`}>
          <div className="flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-2 pt-2 pb-2 max-lg:-mx-1.5 lg:flex-nowrap lg:gap-3 lg:pt-3 lg:pb-1.5">
            <div className="max-lg:-mr-2 max-lg:[&_span]:sr-only">{header}</div>
            <Guide steps={guide} done={stage.guideDone} offer={offer} isPresenting={isPresenting} isShared={isShared} obstacle={obstacleOf(stage, offer.step, customerName, isLoading)} live={liveStepOf(stage.runs, offer.step)} ownerName={ownerName} />
            <AgentSwitch agent={agent} act={act} pausing={pausing} className="max-lg:flex-1 lg:shrink-0" />
            <Link href="/beranda" className="tombol tombol-polos tombol-kecil shrink-0 max-xl:hidden">
              Buka Beranda
            </Link>
            <StageMenu className="shrink-0 xl:hidden" />
          </div>
          <StagePanels
            stage={stage}
            panels={panels}
            tab={tab}
            onTab={openTab}
            countsFrom={`${customerId}-${isLoading}`}
            caption={isPresenting ? captionOf(stage, offer.phase === "ready" ? offer.step : undefined) : null}
            onAnswer={(id) => {
              if (id) open(id);
              openTab("desk");
              // Tombol yang ditekan hilang bersama bilahnya, jadi fokusnya pindah ke kartunya, atau ke mejanya.
              requestAnimationFrame(() => {
                const desk = document.getElementById("meja-pemilik");
                (desk?.querySelector<HTMLElement>("summary[data-kepala]") ?? desk)?.focus({ preventScroll: true });
              });
            }}
          >
            <Problem text={problem} />
            <Problem text={pausing.problem} />
          </StagePanels>
        </div>
      </div>
      <div className={`${WIDTH} pb-16`}>
        <StoreStrip storeName={storeName} about={about} isShared={isShared} />
        <StoreLists {...contents} />
      </div>
    </>
  );
}
