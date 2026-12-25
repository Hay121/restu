"use client";

import { useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { MISSION_TEMPLATES, SCENARIOS } from "@/domain/demo/scenarios";
import { ResetDemoButton } from "@/ui/reset-demo-button";
import { AgentSwitch } from "./agent-switch";
import { CallBar } from "./call-bar";
import { Desk } from "./desk";
import { Phone } from "./phone";
import { askingSentence, pausedNote } from "./sentences";
import { StoreLists } from "./store-lists";
import { TracePanel } from "./trace-panel";
import { useStage } from "./use-stage";

type Scenario = (typeof SCENARIOS)[number];
type Mission = Extract<(typeof MISSION_TEMPLATES)[number], { number: number }>;
type Props = {
  initial: StageView;
  storeName: string;
  ownerName: string;
  isShared: boolean; // Toko bersama juri.
  scenarios: readonly Scenario[];
  missions: typeof MISSION_TEMPLATES;
  header: React.ReactNode;
  children: React.ReactNode; // Pemberitahuan di bawah kepala halaman.
};

// Yang sedang ditulis untuk satu pelanggan.
type Draft = { text: string; hasProof: boolean };
const EMPTY: Draft = { text: "", hasProof: false };

const TABS = { phone: "Pelanggan", desk: "Pemilik", trace: "Jejak" };
type Tab = keyof typeof TABS;
const tabs = Object.keys(TABS) as Tab[];

// Panggung Demo (PRD §7.9): pelanggan, pemilik, dan agen dalam satu bingkai. Di ponsel menjadi tiga tab.
export function Stage({ initial, storeName, ownerName, isShared, scenarios, missions, header, children }: Props) {
  const { stage, problem, sendProblem, isLoading, isSlow, send, act, open } = useStage(initial);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}); // Menurut pelanggannya.
  const [command, setCommand] = useState(""); // Perintah misi yang sedang ditulis pemilik.
  const [isSending, setSending] = useState(false);
  const [tab, setTab] = useState<Tab>("phone");
  const sendButton = useRef<HTMLButtonElement>(null);
  const commandButton = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const { customerId, agent, conversation, chat, approvals, awaitingReply, orders, runs, contents } = stage;
  const { customers } = contents;
  const customerName = customers.find((customer) => customer.id === customerId)?.name ?? "";
  const pending = approvals.filter(({ status }) => status === "pending");
  const draft = drafts[customerId] ?? EMPTY;
  const setDraft = (id: string, change: (typed: Draft) => Partial<Draft>) => setDrafts((current) => ({ ...current, [id]: { ...EMPTY, ...current[id], ...change(current[id] ?? EMPTY) } }));
  // Selama pesanannya belum terbaca, lampirannya dipertahankan. Server yang memastikan tagihannya memang ada.
  const canAttach = isLoading || stage.canAttachProof;
  const hasProof = draft.hasProof && canAttach;

  // Hanya mengisi teksnya, lalu membawa pengunjung ke tombol Kirim. Yang menekan tetap pengunjung.
  function prepare(chip: Scenario | Mission) {
    const isMission = !("customer" in chip);
    if (isMission) {
      setCommand(chip.text);
    } else {
      const id = customers.find(({ name }) => name === chip.customer)?.id ?? customerId;
      open(id);
      setDraft(id, () => ({ text: chip.text, hasProof: "hasProof" in chip }));
    }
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
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <label className="flex max-w-full flex-wrap items-center gap-2 text-sm">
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
            <ResetDemoButton isShared={isShared} />
          </div>
          <div role="group" aria-labelledby="teks-cepat" className="flex flex-wrap items-center gap-2">
            <span id="teks-cepat" className="text-sm">
              Teks cepat
            </span>
            {[...scenarios, ...missions.filter((mission) => "number" in mission)].sort((one, other) => one.number - other.number).map((chip) => (
              <button
                key={chip.number}
                type="button"
                onClick={() => prepare(chip)}
                className="min-h-11 cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-4 text-sm font-semibold hover:bg-manual-lembut"
              >
                {chip.number}. {chip.title}
              </button>
            ))}
          </div>
        </div>

        {/* Di ponsel, status agen, deretan tab, dan satu panel bersama-sama setinggi layar. */}
        <div ref={frame} className="flex h-[calc(100dvh-1.25rem)] min-h-120 scroll-mt-2 scroll-mb-3 flex-col gap-3 lg:contents">
          <div className="sticky top-2 z-10 grid gap-2 lg:contents">
            <AgentSwitch agent={agent} act={act} className="lg:hidden" />
            {problem && (
              <p role="alert" className="rounded-m bg-tolak-lembut px-4 py-2 text-sm font-semibold text-tolak">
                {problem}
              </p>
            )}
            {agent.isPaused && (
              <p aria-hidden className={`rounded-m px-4 py-2 text-sm font-semibold ${agent.blownBecause ? "bg-tolak-lembut text-tolak" : "bg-manual-lembut text-manual"}`}>
                {pausedNote(agent)}
              </p>
            )}
            <TabBar
              key={`${customerId}-${isLoading}`} // Hitungan kejadian baru dimulai lagi untuk pelanggan lain.
              tab={tab}
              onTab={openTab}
              events={{
                phone: chat.map((message) => message.id),
                desk: [
                  ...approvals.map((approval) => `${approval.id}-${approval.status}`),
                  ...awaitingReply.map((customer) => `${customer.customerId}-menunggu`),
                  ...orders.map((order) => `${order.code}-${order.status}`),
                  ...runs.filter((run) => run.finishedAt).map((run) => run.id),
                ],
                trace: runs.flatMap((run) => run.events.map((event) => `${run.id}-${event.id}`)),
              }}
            />
            {/* Di layar lebar semuanya sudah terlihat. Untuk pembaca layar, kalimatnya selalu dibacakan. */}
            <p role="status" className="sr-only">
              {[agent.isPaused ? pausedNote(agent) : "", ...pending.map(askingSentence), ...awaitingReply.map(({ customerName: name }) => `${name} menunggu balasanmu.`)].join(" ")}
            </p>
            {tab !== "desk" && (
              <CallBar
                pending={pending}
                awaitingReply={awaitingReply}
                onAnswer={(id) => {
                  if (id) open(id);
                  openTab("desk");
                }}
              />
            )}
          </div>
          {/* Panel yang tabnya tertutup tidak tampak tetapi tetap punya ukuran, jadi Jejak tetap mengikuti langkah terbaru. */}
          <div className="relative min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(19rem,1fr)_minmax(17rem,0.9fr)_minmax(22rem,1.3fr)] lg:grid-rows-1 lg:gap-4">
            {tabs.map((name) => (
              <div key={name} className={`h-full min-h-0 ${name === tab ? "" : "max-lg:invisible max-lg:absolute max-lg:inset-0"}`}>
                {panels[name]}
              </div>
            ))}
          </div>
        </div>
      </div>
      <StoreLists {...contents} />
    </>
  );
}

type TabBarProps = { tab: Tab; onTab: (tab: Tab) => void; events: Record<Tab, string[]> };

// Angka di tab adalah kejadian yang belum sempat dilihat. Yang sudah dilihat dicatat saat tabnya ditinggalkan.
function TabBar({ tab, onTab, events }: TabBarProps) {
  const [seen, setSeen] = useState(events);
  const [current, setCurrent] = useState(tab);
  if (tab !== current) {
    setSeen({ ...seen, [current]: events[current] });
    setCurrent(tab);
  }
  return (
    <div role="group" aria-label="Pilih panel" className="flex flex-wrap gap-1 rounded-m bg-manual-lembut p-1 lg:hidden">
      {tabs.map((name) => {
        const news = name === tab ? 0 : events[name].filter((event) => !seen[name].includes(event)).length;
        return (
          <button
            key={name}
            type="button"
            aria-pressed={name === tab}
            onClick={() => onTab(name)}
            className="min-h-11 flex-1 cursor-pointer rounded-s font-semibold text-tinta-2 aria-pressed:bg-permukaan aria-pressed:text-tinta"
          >
            {TABS[name]}
            {news > 0 && (
              <span className="ml-1 inline-block rounded-s bg-tinta px-1 text-xs text-kertas">
                {news} <span className="sr-only">baru</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
