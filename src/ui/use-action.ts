import { useEffect, useState } from "react";

// Mengirim satu aksi pemilik ke server. Hasilnya null bila diterima, atau kalimat sebabnya bila tidak.
export type Act = (path: string, body?: object) => Promise<string | null>;

// Di satu layar hanya sebab gagal yang terbaru yang berlaku. Begitu pekerjaan lain dimulai, yang lama dihapus, supaya
// kotaknya tidak terbaca sebagai kegagalan yang baru.
const setters = new Set<(problem: null) => void>();
export function forgetProblems(except?: (problem: null) => void) {
  for (const setProblem of setters) if (setProblem !== except) setProblem(null);
}

export type Action = ReturnType<typeof useAction>;

// Untuk tombol yang menunggu jawaban server: satu aksi tiap kali, dan sebab penolakannya tampil di dekat tombolnya.
export function useAction() {
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    setters.add(setProblem);
    return () => void setters.delete(setProblem);
  }, []);
  async function run(action: () => Promise<string | null>): Promise<boolean> {
    if (isSending) return false;
    forgetProblems(setProblem);
    setSending(true);
    const refusal = await action();
    setProblem(refusal);
    setSending(false);
    return refusal === null;
  }
  return { isSending, problem, setProblem, run };
}
