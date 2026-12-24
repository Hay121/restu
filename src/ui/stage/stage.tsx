"use client";

import { Hourglass } from "lucide-react";
import { useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { SCENARIOS } from "@/domain/demo/scenarios";
import { askingLine, askingSentence } from "./approval-card";
import { Desk } from "./desk";
import { Phone } from "./phone";
import { StoreLists } from "./store-lists";
import { TracePanel } from "./trace-panel";
import { useStage } from "./use-stage";

type Scenario = (typeof SCENARIOS)[number];
type Props = {
  initial: StageView;
  storeName: string;
  ownerName: string;
  scenarios: readonly Scenario[];
  children: React.ReactNode; // Kepala halaman.
};

const TABS = { phone: "Pelanggan", desk: "Pemilik", trace: "Jejak" };
type Tab = keyof typeof TABS;
const tabs = Object.keys(TABS) as Tab[];

// Panggung Demo (PRD §7.9): pelanggan, pemilik, dan agen dalam satu bingkai. Di ponsel menjadi tiga tab.
export function Stage({ initial, storeName, ownerName, scenarios, children }: Props) {
  const { stage, problem, sendProblem, isLoading, isSlow, send, decide, open } = useStage(initial);
  const [draft, setDraft] = useState("");
  const [isSending, setSending] = useState(false);
  const [tab, setTab] = useState<Tab>("phone");
  const sendButton = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const { customerId, chat, approvals, orders, runs, contents } = stage;
  const { customers } = contents;
  const isWorking = stage.activity === "working";
  const customerName = customers.find((customer) => customer.id === customerId)?.name ?? "";
  const pending = approvals.filter(({ status }) => status === "pending");

  // Hanya mengisi teksnya, lalu membawa pengunjung ke tombol Kirim. Yang menekan tetap pengunjung.
  function prepare({ customer, text }: Scenario) {
    open(customers.find(({ name }) => name === customer)?.id ?? customerId);
    setDraft(text);
    setTab("phone");
    requestAnimationFrame(() => {
      sendButton.current?.focus({ preventScroll: true });
      sendButton.current?.form?.scrollIntoView({ block: "nearest" });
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
    setDraft("");
    setSending(true);
    if (!(await send(draft))) {
      setDraft((typed) => (typed ? `${draft}\n${typed}` : draft));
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
        isLoading={isLoading}
        isWorking={isWorking}
        isSlow={isSlow}
        problem={sendProblem}
        sendRef={sendButton}
        draft={draft}
        onDraft={setDraft}
        onSend={sendDraft}
        isSending={isSending}
      />
    ),
    desk: (
      <Desk
        ownerName={ownerName}
        customerId={customerId}
        customerName={customerName}
        approvals={approvals}
        orders={orders}
        latestRun={runs[0]}
        isLoading={isLoading}
        isWorking={isWorking}
        onDecide={decide}
        onOpenChat={(id) => {
          open(id);
          openTab("phone");
        }}
      />
    ),
    trace: <TracePanel runs={runs} isLoading={isLoading} />,
  };

  return (
    <>
      {/* Di layar lebar, kepala dan ketiga panel pas satu layar, jadi semuanya terlihat dalam satu bingkai. */}
      <div className="flex flex-col gap-3 pt-3 lg:h-dvh lg:max-h-240 lg:min-h-160 lg:pb-5">
        {children}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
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
          <div role="group" aria-labelledby="teks-cepat" className="flex flex-wrap items-center gap-2">
            <span id="teks-cepat" className="text-sm">
              Teks cepat
            </span>
            {scenarios.map((scenario) => (
              <button
                key={scenario.number}
                type="button"
                onClick={() => prepare(scenario)}
                className="min-h-11 cursor-pointer rounded-m border border-garis-kuat bg-permukaan px-4 text-sm font-semibold hover:bg-manual-lembut"
              >
                {scenario.number}. {scenario.title}
              </button>
            ))}
          </div>
        </div>

        {/* Di ponsel, gangguan sambungan, deretan tab, dan satu panel bersama-sama setinggi layar. */}
        <div ref={frame} className="flex h-[calc(100dvh-1.25rem)] min-h-120 scroll-mt-2 scroll-mb-3 flex-col gap-3 lg:contents">
          <div className="sticky top-2 z-10 grid gap-2 lg:contents">
            {problem && (
              <p role="alert" className="rounded-m bg-tolak-lembut px-4 py-2 text-sm font-semibold text-tolak">
                {problem}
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
                  ...orders.map((order) => `${order.code}-${order.status}`),
                  ...runs.filter((run) => run.finishedAt).map((run) => run.id),
                ],
                trace: runs.flatMap((run) => run.events.map((event) => `${run.id}-${event.id}`)),
              }}
            />
            {/* Di layar lebar kartunya sudah terlihat. Untuk pembaca layar, kalimatnya selalu dibacakan. */}
            <p role="status" className="sr-only">
              {pending.map(askingSentence).join(" ")}
            </p>
            {pending[0] && tab !== "desk" && (
              <button
                type="button"
                onClick={() => openTab("desk")}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-m bg-tunggu-lembut px-3 py-2 text-left text-sm font-semibold text-tunggu lg:hidden"
              >
                <Hourglass size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
                <span className="grow">{pending.length > 1 ? `Restu menunggu ${pending.length} keputusanmu` : askingLine(pending[0])}</span>
                <span className="underline underline-offset-4">Lihat</span>
              </button>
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
