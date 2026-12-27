"use client";

import { Ban, LockOpen } from "lucide-react";
import { useRef, useState } from "react";
import type { CustomerProfile } from "@/domain/customers/list";
import { Dialog } from "@/ui/dialog";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useOwnerAct } from "./use-owner-act";

const BLOCK = {
  icon: Ban,
  open: "Blokir pelanggan",
  verb: "Blokir",
  busy: "Memblokir…",
  path: "customers/block",
  effect: "Restu berhenti membalas dan mengiriminya pesan, termasuk pengingat bayar dan kabar kiriman. Permintaannya yang menunggu restumu dibatalkan. Pesannya tetap masuk, dan kamu tetap bisa membalasnya sendiri.",
};
const UNBLOCK = {
  icon: LockOpen,
  open: "Buka blokir",
  verb: "Buka blokir",
  busy: "Membuka…",
  path: "customers/unblock",
  effect: "Restu melayaninya lagi seperti biasa. Pesan yang belum terjawab langsung dikerjakan, sesuai Batas Kuasa.",
};

export function BlockButton({ customer: { id, name, isBlocked } }: { customer: Pick<CustomerProfile, "id" | "name" | "isBlocked"> }) {
  const act = useOwnerAct(id);
  const { isSending, problem, setProblem, run } = useAction();
  const dialog = useRef<HTMLDialogElement>(null);
  const next = isBlocked ? UNBLOCK : BLOCK;
  // Layarnya dimuat ulang sebelum dialognya tertutup, jadi pertanyaannya dipegang sejak dibuka.
  const [asked, setAsked] = useState(next);
  const { verb, busy, path, effect } = asked;

  function open() {
    setAsked(next);
    setProblem(null);
    dialog.current?.showModal();
  }
  async function confirm() {
    if (await run(() => act(path))) dialog.current?.close();
  }

  return (
    <div>
      <button type="button" onClick={open} className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]">
        <next.icon size={18} strokeWidth={2} aria-hidden /> {next.open}
      </button>
      <Dialog ref={dialog} title={`${verb} ${name}?`}>
        <p>{effect}</p>
        <Problem text={problem} />
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" aria-disabled={isSending} onClick={confirm} className="tombol grow">
            {isSending ? busy : verb}
          </button>
          <button type="button" onClick={() => dialog.current?.close()} className="tombol tombol-polos grow">
            Batal
          </button>
        </div>
      </Dialog>
    </div>
  );
}
