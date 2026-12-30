import { useEffect, useRef, useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { Tab } from "./tab-bar";

// Waktu sebelum pindah dari sebuah panel, supaya yang baru terjadi di sana sempat terlihat. Di sisi pemilik, capnya.
const HOLD_MS: Record<Tab, number> = { phone: 1_200, restu: 900, desk: 2_600 };

// Panel yang sedang ada kejadiannya: ke pemilik begitu ada yang menunggunya, ke Restu selama ia bekerja, lalu ke hasilnya.
export function busiestTab({ activity, approvals, awaitingReply, customerId, runs }: Pick<StageView, "activity" | "approvals" | "awaitingReply" | "customerId" | "runs">): Tab {
  const isAsking = approvals.some((approval) => approval.status === "pending" && (approval.customerId === customerId || approval.customerId === null));
  if (isAsking || activity === "stuck" || awaitingReply.some((customer) => customer.customerId === customerId)) return "desk";
  if (runs.some(({ status }) => status === "queued" || status === "running")) return "restu";
  return runs[0]?.trigger === "owner_mission" ? "restu" : "phone";
}

// Di ponsel hanya satu panel yang tampak. Selama ceritanya diikuti, panelnya berganti sendiri. Begitu pengunjung memilih
// panelnya, ia tidak ditarik lagi sampai mulai lagi.
export function useStoryTab(stage: Parameters<typeof busiestTab>[0], { startsFollowing = false, isMoving = true } = {}) {
  const [tab, setTab] = useState<Tab>("phone");
  const [isFollowing, setFollowing] = useState(startsFollowing);
  const busiest = busiestTab(stage);
  const newest = useRef(busiest);
  useEffect(() => {
    newest.current = busiest;
  }, [busiest]);
  const isLeaving = isFollowing && isMoving && busiest !== tab;
  useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(() => setTab(newest.current), HOLD_MS[tab]);
    return () => clearTimeout(timer);
  }, [isLeaving, tab]);
  return {
    tab,
    choose: (chosen: Tab) => {
      setTab(chosen);
      setFollowing(false);
    },
    followFrom: (start: Tab) => {
      setTab(start);
      setFollowing(true);
    },
  };
}
