"use client";

import { useId, useRef, useState } from "react";
import type { CustomerProfile } from "@/domain/customers/list";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useOwnerAct } from "./use-owner-act";

const BLOCK = {
  open: "Blokir pelanggan",
  verb: "Blokir",
  busy: "Memblokir…",
  path: "customers/block",
  effect: "Restu berhenti membalas dan mengiriminya pesan, termasuk pengingat bayar dan kabar kiriman. Permintaannya yang menunggu restumu dibatalkan. Pesannya tetap masuk, dan kamu tetap bisa membalasnya sendiri.",
};
const UNBLOCK = {
  open: "Buka blokir",
  verb: "Buka blokir",
  busy: "Membuka…",
  path: "customers/unblock",
  effect: "Restu melayaninya lagi seperti biasa. Pesan yang belum terjawab langsung dikerjakan, sesuai Batas Kuasa.",
};
const BUTTON = "min-h-11 cursor-pointer rounded-m px-4 font-semibold aria-disabled:cursor-default aria-disabled:opacity-60";
const PLAIN = `${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;

export function BlockButton({ customer: { id, name, isBlocked } }: { customer: Pick<CustomerProfile, "id" | "name" | "isBlocked"> }) {
  const act = useOwnerAct(id);
  const { isSending, problem, setProblem, run } = useAction();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const next = isBlocked ? UNBLOCK : BLOCK;
  // Layarnya dimuat ulang sebelum dialognya tertutup, jadi pertanyaannya dipegang sejak dibuka.
  const [asked, setAsked] = useState(next);
  const { verb, busy, path, effect } = asked;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAsked(next);
          setProblem(null);
          dialog.current?.showModal();
        }}
        className={PLAIN}
      >
        {next.open}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} className="m-auto w-88 max-w-[calc(100vw-2.5rem)] rounded-l bg-permukaan p-5 text-tinta shadow-kartu backdrop:bg-tinta/50">
        <h2 id={titleId} className="text-lg font-bold">
          {verb} {name}?
        </h2>
        <p className="mt-1">{effect}</p>
        <Problem text={problem} />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            aria-disabled={isSending}
            onClick={async () => {
              if (await run(() => act(path))) dialog.current?.close();
            }}
            className={`${BUTTON} grow bg-tinta text-kertas`}
          >
            {isSending ? busy : verb}
          </button>
          <button type="button" onClick={() => dialog.current?.close()} className={`${PLAIN} grow`}>
            Batal
          </button>
        </div>
      </dialog>
    </>
  );
}
