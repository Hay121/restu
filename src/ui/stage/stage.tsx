"use client";

import { useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { GuideStep, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { ResetDemoButton } from "@/ui/reset-demo-button";
import { AgentSwitch } from "./agent-switch";
import { captionOf } from "./caption";
import { Desk } from "./desk";
import { Guide } from "./guide";
import { StagePanels, type Tab } from "./panels";
import { Phone } from "./phone";
import { StoreLists } from "./store-lists";
import { TracePanel } from "./trace-panel";
import { useStage } from "./use-stage";

type Props = {
  initial: StageView;
  storeName: string;
  ownerName: string;
  isShared: boolean; // Toko bersama juri.
  guide: GuideStep[];
  missions: typeof MISSION_TEMPLATES;
  isPresenting?: boolean; // Mode Presentasi: satu kalimat besar menjelaskan yang sedang terjadi.
  header: React.ReactNode;
  children: React.ReactNode; // Pemberitahuan di bawah kepala halaman.
};

// Yang sedang ditulis untuk satu pelanggan.
type Draft = { text: string; hasProof: boolean };
const EMPTY: Draft = { text: "", hasProof: false };

// Panggung Demo (PRD §7.9): pelanggan, pemilik, dan agen dalam satu bingkai. Di ponsel menjadi tiga tab.
export function Stage({ initial, storeName, ownerName, isShared, guide, missions, isPresenting = false, header, children }: Props) {
  const { stage, problem, sendProblem, isLoading, isSlow, send, act, open } = useStage(initial);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}); // Menurut pelanggannya.
  const [command, setCommand] = useState(""); // Perintah misi yang sedang ditulis pemilik.
  const [isSending, setSending] = useState(false);
  const [ordersWanted, setOrdersWanted] = useState<object | null>(null); // Objek baru tiap kali Panduan meminta pesanannya dibuka.
  const [tab, setTab] = useState<Tab>("phone");
  const sendButton = useRef<HTMLButtonElement>(null);
  const commandButton = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const { customerId, agent, conversation, chat, runs, contents } = stage;
  const { customers } = contents;
  const customerName = customers.find((customer) => customer.id === customerId)?.name ?? "";
  const draft = drafts[customerId] ?? EMPTY;
  const setDraft = (id: string, change: (typed: Draft) => Partial<Draft>) => setDrafts((current) => ({ ...current, [id]: { ...EMPTY, ...current[id], ...change(current[id] ?? EMPTY) } }));
  // Selama pesanannya belum terbaca, lampirannya dipertahankan. Server yang memastikan tagihannya memang ada.
  const canAttach = isLoading || stage.canAttachProof;
  const hasProof = draft.hasProof && canAttach;

  // Hanya mengisi teksnya, lalu membawa pengunjung ke tombol Kirim. Yang menekan tetap pengunjung.
  function prepare({ customer, text, hasProof: withProof = false }: GuideStep) {
    const id = customers.find(({ name }) => name === customer)?.id ?? customerId;
    open(id);
    if (!text) {
      setOrdersWanted({});
      return openTab("desk");
    }
    const isMission = !customer;
    if (isMission) setCommand(text);
    else setDraft(id, () => ({ text, hasProof: withProof }));
    setTab(isMission ? "desk" : "phone");
    const { current: button } = isMission ? commandButton : sendButton;
    requestAnimationFrame(() => {
      button?.focus({ preventScroll: true });
      button?.form?.scrollIntoView({ block: "nearest" });
    });
  }

  // Di ponsel, halaman digeser sampai deretan tab ada di puncak layar dan panel yang dibuka mulai tepat di bawahnya.
  function openTab(next: Tab) {
    setTab(next);
    frame.current?.scrollIntoView({ block: "start" });
  }

  // Kotaknya langsung kosong supaya bisa dipakai lagi. Bila gagal, isinya kembali di atas ketikan yang baru, dan
  // tab Pelanggan dibuka karena sebabnya tampil di sana.
  async function sendDraft() {
    setDraft(customerId, () => EMPTY);
    setSending(true);
    if (!(await send(draft.text, hasProof))) {
      setDraft(customerId, (typed) => ({ text: typed.text ? `${draft.text}\n${typed.text}` : draft.text, hasProof: hasProof || typed.hasProof }));
      setTab("phone");
    }
    setSending(false);
  }

  const panels: Record<Tab, React.ReactNode> = {
    phone: (
      <Phone
        storeName={storeName}
        customerName={customerName}
        chat={chat}
        isTakenOver={conversation?.isTakenOver === true}
        activity={stage.activity}
        isLoading={isLoading}
        isSlow={isSlow}
        problem={sendProblem}
        sendRef={sendButton}
        draft={draft.text}
        onDraft={(text) => setDraft(customerId, () => ({ text }))}
        onSend={sendDraft}
        isSending={isSending}
        proof={hasProof ? "attached" : stage.canAttachProof ? "available" : "unavailable"}
        onProof={(isAttached) => setDraft(customerId, () => ({ hasProof: isAttached }))}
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
        mission={{ templates: missions, text: command, onText: setCommand, sendRef: commandButton }}
      />
    ),
    trace: <TracePanel runs={runs} isLoading={isLoading} />,
  };

  return (
    <>
      {/* Di layar lebar, kepala dan ketiga panel pas satu layar, jadi semuanya terlihat dalam satu bingkai. */}
      <div className="flex flex-col gap-3 pt-3 lg:h-dvh lg:max-h-240 lg:min-h-160 lg:pb-5">
        <div className="flex items-center gap-x-6">
          <div className="min-w-0 grow">{header}</div>
          <AgentSwitch agent={agent} act={act} className="shrink-0 max-lg:hidden" />
        </div>
        {children}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex max-w-full items-center gap-2">
            <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              Kamu sebagai
              <select
                value={customerId}
                onChange={(event) => open(event.target.value)}
                className="min-h-11 max-w-full rounded-m border border-garis-kuat bg-permukaan px-3 text-base font-semibold"
              >
                {customers.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <ResetDemoButton isShared={isShared} isCompact />
          </div>
          <Guide steps={guide} done={stage.guideDone} onPick={prepare} isPresenting={isPresenting} isShared={isShared} />
        </div>

        <StagePanels
          stage={stage}
          panels={panels}
          tab={tab}
          onTab={openTab}
          countsFrom={`${customerId}-${isLoading}`}
          caption={isPresenting ? captionOf(stage) : null}
          onAnswer={(id) => {
            if (id) open(id);
            openTab("desk");
          }}
          frameRef={frame}
        >
          <AgentSwitch agent={agent} act={act} className="lg:hidden" />
          {problem && (
            <p role="alert" className="rounded-m bg-tolak-lembut px-4 py-2 text-sm font-semibold text-tolak">
              {problem}
            </p>
          )}
        </StagePanels>
      </div>
      <StoreLists {...contents} />
    </>
  );
}
