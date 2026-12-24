"use client";

import { useEffect, useState } from "react";
import type { StageView } from "@/agent/trace/stage";

const RETRY_MS = 2_000;
// Setiap jawaban tanpa kabar baru memakan kira-kira 20 detik. Sesudah 10 menit layar berhenti bertanya, supaya
// tab yang ditinggal tidak menghabiskan jatah gratis Vercel.
const MAX_QUIET_ANSWERS = 30;
const OFFLINE = "Sambungan terputus. Mencoba lagi…";
const GAVE_UP = "Belum ada kabar dari agen. Muat ulang halamannya untuk mengecek lagi.";

// Belum terbaca: kursor -1 pasti berbeda dari milik server, jadi permintaan pertamanya langsung dijawab.
const unread = { cursor: -1, isWorking: true, chat: [], orders: [], runs: [] };

// Menjaga isi panggung tetap sama dengan server. Selama agen bekerja, satu permintaan selalu menunggu di
// /api/sync, dan jawabannya memicu permintaan berikutnya. Tab yang tersembunyi tidak meminta apa pun.
export function useStage(initial: StageView) {
  const [stage, setStage] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [sendProblem, setSendProblem] = useState<string | null>(null);
  const [quietAnswers, setQuietAnswers] = useState(0);
  const [isVisible, setVisible] = useState(true);
  const [isStale, setStale] = useState(true); // Baru dibuka (bisa lewat tombol kembali) atau pernah tersembunyi.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const update = () => {
      setVisible(!document.hidden);
      if (document.hidden) setStale(true);
    };
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const { customerId, cursor, isWorking } = stage;
  const hasGivenUp = isWorking && quietAnswers >= MAX_QUIET_ANSWERS;
  const shouldAsk = isVisible && (isStale || (isWorking && !hasGivenUp));
  useEffect(() => {
    if (!shouldAsk) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    fetch(`/api/sync?customer=${customerId}&after=${cursor}`, { signal: controller.signal })
      .then(readAnswer)
      .then((next) => {
        setStage(next);
        setQuietAnswers((count) => (next.cursor === cursor ? count + 1 : 0));
        setStale(false);
        setProblem(null);
      })
      .catch((error: Error) => {
        if (controller.signal.aborted) return;
        setProblem(error instanceof Refusal ? error.message : OFFLINE);
        if (error instanceof Refusal && error.isFinal) return;
        retry = setTimeout(() => setAttempt((count) => count + 1), RETRY_MS);
      });
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
    // stage ikut diawasi, bukan hanya kursornya: jawaban tanpa perubahan pun harus disusul permintaan berikutnya.
  }, [stage, customerId, cursor, shouldAsk, attempt]);

  // Mengembalikan false bila pesannya belum terkirim. Sebabnya ada di sendProblem.
  async function send(text: string): Promise<boolean> {
    try {
      const response = await fetch("/api/sim/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ customerId, text }),
      });
      const next = await readAnswer(response);
      setProblem(null);
      setSendProblem(null);
      setQuietAnswers(0);
      setStage((current) => (current.customerId === next.customerId ? next : current)); // Bisa saja sudah pindah pelanggan.
      return true;
    } catch (error) {
      setSendProblem(error instanceof Refusal ? error.message : "Pesannya belum terkirim. Periksa sambunganmu, lalu coba lagi.");
      return false;
    }
  }

  const open = (nextId: string) => {
    if (nextId === customerId) return;
    setProblem(null);
    setSendProblem(null);
    setQuietAnswers(0);
    setStage({ ...stage, ...unread, customerId: nextId }); // Isi tokonya sama untuk semua pelanggan.
  };

  return {
    stage,
    problem: problem ?? (hasGivenUp ? GAVE_UP : null),
    sendProblem,
    isLoading: cursor < 0,
    isSlow: quietAnswers > 0,
    send,
    open,
  };
}

// Penolakan dari server sudah berupa kalimat untuk pengunjung. Yang bukan gangguan server tidak perlu dicoba lagi.
class Refusal extends Error {
  readonly isFinal: boolean;
  constructor(message: string, status: number) {
    super(message);
    this.isFinal = status < 500;
  }
}

async function readAnswer(response: Response): Promise<StageView> {
  const body = await response.json();
  if (!response.ok) throw new Refusal(body.error, response.status);
  return body;
}
