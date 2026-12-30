import { useEffect, useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import { isCutShort } from "./speech";
import type { Tab } from "./tab-bar";

// Waktu sebelum pindah dari sebuah panel, supaya yang baru terjadi di sana sempat terlihat. Di sisi pemilik, capnya.
const HOLD_MS: Record<Tab, number> = { phone: 1_200, restu: 900, desk: 2_600 };

type Scene = Pick<StageView, "activity" | "agent" | "approvals" | "awaitingReply" | "conversation" | "customerId" | "runs">;

// Panel yang sedang ada kejadiannya: ke pemilik begitu ada yang menunggunya, ke Restu selama ia bekerja, lalu ke hasilnya. Yang
// dihentikan Jeda tetap di Restu, karena di situ terlihat ia berhenti.
export function busiestTab(stage: Scene): Tab {
  const { activity, approvals, awaitingReply, customerId, runs } = stage;
  const isAsking = approvals.some((approval) => approval.status === "pending" && (approval.customerId === customerId || approval.customerId === null));
  if (isAsking || activity === "stuck" || awaitingReply.some((customer) => customer.customerId === customerId)) return "desk";
  if (runs.some(({ status }) => status === "queued" || status === "running") || isCutShort(stage)) return "restu";
  return runs[0]?.trigger === "owner_mission" ? "restu" : "phone";
}

type Place = { tab: Tab; isFollowing: boolean; choices: number }; // choices: berapa kali pengunjung memilih panelnya sendiri.

// Di ponsel hanya satu panel yang tampak. Selama ceritanya diikuti, panelnya berganti sendiri. Begitu pengunjung memilih
// panelnya, ia tidak ditarik lagi sampai mulai lagi.
export function useStoryTab(stage: Scene, { startsFollowing = false, isMoving = true } = {}) {
  const [{ tab, isFollowing, choices }, setPlace] = useState<Place>({ tab: "phone", isFollowing: startsFollowing, choices: 0 });
  const busiest = busiestTab(stage);
  const newest = useRef(busiest);
  useEffect(() => {
    newest.current = busiest;
  }, [busiest]);
  const isLeaving = isFollowing && isMoving && busiest !== tab;
  useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(() => setPlace((now) => ({ ...now, tab: newest.current })), HOLD_MS[tab]);
    return () => clearTimeout(timer);
  }, [isLeaving, tab]);
  return {
    tab,
    choose: (chosen: Tab) => setPlace((now) => ({ tab: chosen, isFollowing: false, choices: now.choices + 1 })),
    // Sering baru dipanggil sesudah servernya menjawab. Yang selama menunggu sudah memilih panelnya sendiri tidak ditarik kembali.
    followFrom: (start: Tab) => setPlace((now) => (now.choices === choices ? { ...now, tab: start, isFollowing: true } : now)),
  };
}
