import { useState } from "react";

// Mengirim satu aksi pemilik ke server. Hasilnya null bila diterima, atau kalimat sebabnya bila tidak.
export type Act = (path: string, body?: object) => Promise<string | null>;

// Untuk tombol yang menunggu jawaban server: satu aksi tiap kali, dan sebab penolakannya tampil di dekat tombolnya.
export function useAction() {
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(action: () => Promise<string | null>): Promise<boolean> {
    if (isSending) return false;
    setSending(true);
    const refusal = await action();
    setProblem(refusal);
    setSending(false);
    return refusal === null;
  }
  return { isSending, problem, setProblem, run };
}
