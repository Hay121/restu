import { createElement } from "react";
import type { ToolEvent } from "@/agent/trace/read";
import { CONTROL } from "@/ui/control";
import { TypingDots } from "@/ui/typing-dots";
import { Unbroken } from "@/ui/unbroken";
import { forOwner, inPlainWords } from "./for-owner";
import { ControlBadge, type Look } from "./look";
import { Technical } from "./technical";
import { iconOf } from "./tool-icon";

type Approval = NonNullable<ToolEvent["approval"]>;

function verdictOf({ status, isQuestion, time, change, note }: Approval): string | null {
  if (isQuestion && status === "approved") return `Kamu menjawab pukul ${time}: ${change}`;
  if (isQuestion && status === "rejected") return `Kamu lewati pukul ${time}.`;
  switch (status) {
    case "approved":
      return `Kamu setujui pukul ${time}.`;
    case "edited_approved":
      return `Kamu setujui pukul ${time}, diubah jadi ${change}.`;
    case "rejected":
      return `Kamu tolak pukul ${time}${note ? `: ${note}` : "."}`;
    case "expired":
      return `Tidak dijawab sampai pukul ${time}.`;
    default:
      return null;
  }
}

// Dua sebab ini dijelaskan untuk model, bukan untuk pemilik. Rinciannya tetap ada di tampilan teknis.
function failureOf({ code, message }: NonNullable<ToolEvent["problem"]>): string {
  if (code === "SKIPPED") return "Ditunda, karena langkah sebelumnya harus beres dulu.";
  if (code === "INVALID_ARGS") return "Tidak berhasil: isiannya salah dan dikembalikan ke AI untuk diperbaiki.";
  return `Tidak berhasil: ${forOwner(message)}`;
}

// Yang harus terbaca dari satu langkah selain kalimatnya: yang menahan, yang diputuskan, dan yang gagal.
export function outcomeOf({ decision, approval, state, problem }: ToolEvent, isRunOver: boolean) {
  const isWaiting = approval?.status === "pending";
  const limit = decision && decision.kind !== "ALLOW" ? forOwner(decision.reason) : null;
  const isApproved = approval?.status === "approved" || approval?.status === "edited_approved";
  return {
    isWaiting,
    isOpen: state === "running" && !isRunOver && (isWaiting || !approval),
    limit,
    verdict: approval && verdictOf(approval),
    failure: problem && (!limit || (isApproved && decision?.kind !== "DENY")) ? failureOf(problem) : null, // Yang ditahan aturan sudah menyebut sebabnya.
  };
}

export type StepProps = {
  step: ToolEvent;
  look: Look | null; // null: mesin kebijakan belum atau tidak ditanya.
  isFirst: boolean; // Langkah pertama di bawah kendali ini, jadi kendalinya disebut di sini.
  isRunOver: boolean;
  isRefused?: boolean; // Larangan yang menutup ceritanya. Panelnya berhenti di sini, bukan di ujungnya.
  delayMs?: number; // Jeda baris yang baru tercetak.
};

// Satu langkah agen: hasilnya dulu, lalu alasannya, siapa yang mengizinkan, dan akibatnya. Rel di tepi kirinya
// memperlihatkan siapa yang memegang kendali. Yang sedang berjalan atau ditunggu memakai kertas putih.
export function StepLine({ step, look, isFirst, isStriped = false, isRunOver, isRefused = false, isTechnical, delayMs }: StepProps & { isStriped?: boolean; isTechnical: boolean }) {
  const { name, label, sentence, unsent, reason, approval, state, problem, source, isSimulated } = step;
  const { isWaiting, isOpen, limit, verdict, failure } = outcomeOf(step, isRunOver);
  const isHeld = limit !== null; // Hanya di sini ada dua yang bicara, jadi hanya di sini disebut siapa yang mana.
  return (
    <li data-denied={isRefused ? "" : undefined} className={`border-l-[5px] ${look ? CONTROL[look.control].rail : isOpen ? CONTROL.auto.rail : "border-garis-kuat"} ${isFirst ? "not-first:mt-2.5" : ""}`}>
      {look && isFirst && (
        <div className="bg-arsip py-1 pl-3">
          <ControlBadge {...look} />
        </div>
      )}
      <div className={`flex gap-2.5 py-2.5 pr-2.5 pl-3 ${isOpen ? "bg-kertas" : isStriped ? "bg-arsip-tua" : "bg-arsip"}`}>
        {createElement(iconOf(name), { size: 18, strokeWidth: 2, className: "mt-[0.15em] shrink-0", "aria-hidden": true })}
        <div style={{ animationDelay: `${delayMs ?? 0}ms` }} className={`min-w-0 grow text-sm wrap-anywhere ${delayMs === undefined ? "" : "motion-safe:animate-cetak"}`}>
          <h4 className={isTechnical ? "font-bold text-arsip-teks" : "sr-only"}>{label}</h4>
          <p className="text-[0.9375rem] leading-snug font-bold first-letter:uppercase">
            <Unbroken text={sentence} />
          </p>
          {unsent && <p className="mt-1 whitespace-pre-line">Isinya: “{unsent}”</p>}
          {(reason || isSimulated) && (
            <p className="mt-0.5 text-arsip-teks">
              {isHeld && reason && "Alasan Restu: "}
              {reason && inPlainWords(reason)} {isSimulated && <span className="rounded-s border border-arsip-teks/60 px-1 text-xs whitespace-nowrap">{source} simulasi</span>}
            </p>
          )}
          {limit && (
            <p className="mt-1 font-semibold">
              <span className={look?.control === "deny" ? CONTROL.deny.text : ""}>Aturan toko:</span> {limit}
            </p>
          )}
          {verdict && <p className="mt-1 font-bold">{verdict}</p>}
          {failure && <p className="mt-1 font-semibold">{failure}</p>}
          {isOpen && (
            <p className="mt-1 flex items-center gap-2 text-tinta-2">
              {isWaiting ? `Restu berhenti di sini, menunggu ${approval?.isQuestion ? "jawabanmu" : "keputusanmu"}.` : "Langkah ini sedang berjalan"}
              {!isWaiting && <TypingDots />}
            </p>
          )}
          {state === "running" && isRunOver && <p className="mt-1">Langkah ini tidak dikerjakan.</p>}
          {isTechnical && <Technical {...step} result={step.output ?? problem} />}
        </div>
      </div>
    </li>
  );
}
