"use client";

import { useRef, useState, type RefObject } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { GuideStep } from "@/domain/demo/scenarios";
import { Problem } from "@/ui/problem";
import type { Zone } from "@/ui/ruler";
import { useAction, type Act } from "@/ui/use-action";
import { ActBar } from "./act-bar";
import { PauseButton } from "./agent-switch";
import { captionOf } from "./caption";
import { Desk } from "./desk";
import { Extras } from "./extras";
import { StagePanels, type Tab } from "./panels";
import { Phone } from "./phone";
import { RestuPanel } from "./restu-panel";
import { speechOf } from "./speech";
import { StageMenu } from "./stage-menu";
import { actsOf, castOf, currentActOf, draftOf, EMPTY, endingOf, extrasOf, firstDraftOf, nextMoveOf, NOTHING_TO_PROVE, openingOf, PLAYED_BEFORE, readyStoryOf, type Draft } from "./story";
import { useDecision } from "./use-decision";
import { useStage } from "./use-stage";
import { useStoryTab } from "./use-story-tab";

type Props = {
  initial: StageView;
  storeName: string;
  ownerName: string;
  isShared: boolean; // Toko bersama juri.
  guide: GuideStep[];
  limit?: Zone[]; // Batas diskon tokonya.
  isPresenting?: boolean; // Mode Presentasi: satu kalimat besar menjelaskan yang sedang terjadi.
  about?: string; // Toko mana yang dibuka, dan sampai kapan.
  header: React.ReactNode; // Lambang di ujung kiri bilah atas.
  children: React.ReactNode; // Pemberitahuan di puncak halaman.
};

// Panggung Demo (PRD §7.9, disederhanakan di docs/adr/0022): pelanggan, Restu, dan pemilik dalam satu layar. Di ponsel menjadi
// tiga tab.
export function Stage({ initial, storeName, ownerName, isShared, guide, limit, isPresenting = false, about = "", header, children }: Props) {
  const { stage, problem, sendProblem, isLoading, isSlow, send, act, open } = useStage(initial);
  const { tab, choose, followFrom } = useStoryTab(stage);
  const acts = actsOf(guide);
  const isStoryOver = acts.every(({ number }) => stage.guideDone.includes(number));
  // Toko bersama yang ceritanya sudah dimainkan orang lain sebelum halaman ini dibuka.
  const [wasPlayed, setWasPlayed] = useState(isShared && isStoryOver);
  const pausing = useAction();
  const paying = useAction();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}); // Menurut pelanggannya. Yang belum disentuh berisi contohnya.
  const [command, setCommand] = useState<string | null>(null); // Perintah pemilik. null: kotaknya belum diminta.
  const [outgoing, setOutgoing] = useState<{ customerId: string; text: string } | null>(null); // Pesan yang belum dijawab server.
  const [playing, setPlaying] = useState<GuideStep | null>(null); // Cerita yang terakhir dimulai.
  const [toldProblem, setToldProblem] = useState(sendProblem);
  const nextButton = useRef<HTMLButtonElement>(null);
  const commandButton = useRef<HTMLButtonElement>(null);
  const extras = useRef<HTMLDialogElement>(null);

  const { customerId, agent, conversation, chat, guideDone } = stage;
  const { customers } = stage.contents;
  const customerName = customers.find((customer) => customer.id === customerId)?.name ?? "";
  const draft = drafts[customerId] ?? (stage.activity === "idle" ? firstDraftOf(guide, customerName, guideDone) : EMPTY);
  const write = (id: string, change: (typed: Draft) => Draft) => setDrafts((current) => ({ ...current, [id]: change(current[id] ?? EMPTY) }));
  // Selama pesanannya belum terbaca, lampirannya dipertahankan. Server yang memastikan tagihannya memang ada.
  const canAttach = isLoading || stage.canAttachProof;
  const hasProof = draft.hasProof && canAttach;

  const move = nextMoveOf({ stage, guide, customerName, isLoading, draft, playing });
  const ready = command?.trim() ? guide.find(({ customer }) => !customer) : readyStoryOf(guide, draft, move);
  const ending = endingOf(guide, stage);
  const opening = draft.hasProof && !canAttach ? NOTHING_TO_PROVE : ready ? openingOf(ready) : wasPlayed ? PLAYED_BEFORE : null;

  // Yang dilakukan pengunjung diikuti: di ponsel panelnya berpindah sendiri ke tempat kejadian berikutnya.
  const actAndFollow = (from: Tab): Act => async (path, body) => {
    const refusal = await act(path, body);
    if (refusal === null) {
      setWasPlayed(false);
      followFrom(from);
    }
    return refusal;
  };
  const { freshId, decide } = useDecision(stage, actAndFollow("desk"));

  // Sebab gagalnya tampil di ponselnya. Yang sudah pindah pelanggan tidak ditarik kembali.
  if (sendProblem !== toldProblem) {
    setToldProblem(sendProblem);
    if (sendProblem?.customerId === customerId) choose("phone");
  }

  // Membuka orangnya dan mengisi teksnya, lalu membawa pengunjung ke tombolnya. Yang menekan tetap pengunjung.
  function play(story: GuideStep) {
    if (story.customer) {
      const id = customers.find(({ name }) => name === story.customer)?.id ?? customerId;
      open(id);
      if (story.text) write(id, () => draftOf(story));
    } else setCommand(story.text ?? "");
    choose(story.customer ? "phone" : "desk");
    focusOn(story.customer ? nextButton : commandButton); // Kotak perintahnya bisa baru muncul sesudah ini.
  }

  function pressNext() {
    if (move.kind === "pay") return paying.run(() => actAndFollow("phone")("demo/step", { orderCode: move.orderCode, step: "pay" }));
    if (move.kind === "go") return play(move.story);
    if (move.kind === "more") return extras.current?.showModal();
  }

  // Kotaknya langsung kosong supaya bisa dipakai lagi. Bila gagal, isinya kembali di atas ketikan yang baru.
  async function sendDraft() {
    write(customerId, () => EMPTY);
    setOutgoing({ customerId, text: draft.text });
    setPlaying(draft.story ?? null);
    setWasPlayed(false);
    followFrom("phone");
    const isSent = await send(draft.text, hasProof);
    if (!isSent) write(customerId, (typed) => ({ ...draft, text: typed.text ? `${draft.text}\n${typed.text}` : draft.text, hasProof: hasProof || typed.hasProof }));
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
        problem={sendProblem?.customerId === customerId ? sendProblem.text : paying.problem}
        draft={draft.text}
        onDraft={(text) => write(customerId, () => ({ text, hasProof: draft.hasProof, story: text ? draft.story : undefined }))}
        onSend={sendDraft}
        isSending={outgoing !== null || paying.isSending}
        outgoing={outgoing?.customerId === customerId ? outgoing.text : null}
        proof={hasProof ? "attached" : stage.canAttachProof ? "available" : "unavailable"}
        onProof={(isAttached) => write(customerId, () => ({ ...draft, hasProof: isAttached }))}
        next={{ ref: nextButton, move, onPress: pressNext }}
        cast={{ customers, customerId, names: castOf(guide), onPick: open }}
      />
    ),
    desk: (
      <Desk
        stage={stage}
        ownerName={ownerName}
        customerName={customerName}
        isLoading={isLoading}
        freshId={freshId}
        decide={decide}
        act={actAndFollow("desk")}
        onOpenChat={(id) => {
          open(id);
          choose("phone");
        }}
        limit={limit}
        command={command === null ? undefined : { text: command, onText: (text) => setCommand((opened) => (opened === null ? null : text)), onSent: () => setCommand(null), sendRef: commandButton }}
      />
    ),
    restu: <RestuPanel stage={stage} speech={speechOf({ stage, customerName, isLoading, freshId, opening, ending: ending?.speech, isStoryOver })} isLoading={isLoading} />,
  };

  return (
    // Tepat satu layar, jadi semuanya terlihat dalam satu bingkai. Tinggi terkecilnya bertambah lebih cepat daripada hurufnya,
    // supaya panelnya tetap kebagian tempat saat hurufnya dibesarkan.
    <div className="flex h-dvh min-h-[calc(70rem-600px)] flex-col lg:max-h-272 lg:min-h-160">
      {children}
      <div className="mx-auto flex min-h-0 w-full max-w-[90rem] flex-1 flex-col px-5 lg:px-7 lg:pb-5">
        <div className="flex shrink-0 flex-wrap items-center gap-2 pt-2 pb-2 max-lg:-mx-1.5 lg:flex-nowrap lg:gap-3 lg:pt-3 lg:pb-1.5">
          <div className="max-lg:grow">{header}</div>
          <ActBar acts={acts} done={guideDone} current={currentActOf(guide, guideDone, ready)} onPick={play} className="max-lg:order-last max-lg:basis-full lg:mx-auto lg:w-full lg:max-w-170" />
          <PauseButton agent={agent} act={act} pausing={pausing} />
          <StageMenu about={about} isShared={isShared} isPresenting={isPresenting} onExtras={() => extras.current?.showModal()} />
        </div>
        <StagePanels
          stage={stage}
          panels={panels}
          tab={tab}
          onTab={choose}
          countsFrom={`${customerId}-${isLoading}`}
          caption={isPresenting ? captionOf(stage, ready, ending?.caption) : null}
          onAnswer={(id) => {
            if (id) open(id);
            choose("desk");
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
      <Extras ref={extras} stories={extrasOf(guide)} done={guideDone} ownerName={ownerName} onPick={play} />
    </div>
  );
}

const focusOn = (button: RefObject<HTMLButtonElement | null>) =>
  requestAnimationFrame(() => {
    button.current?.focus({ preventScroll: true });
    button.current?.form?.scrollIntoView({ block: "nearest" });
  });
