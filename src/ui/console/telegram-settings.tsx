"use client";

import { ExternalLink, Send, Unlink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LinkStatus } from "@/domain/telegram/link";
import { formatWib } from "@/lib/time";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { useOwnerAct } from "./use-owner-act";

const MINUTE_MS = 60_000;
const BUTTON = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-m px-4 text-sm font-semibold aria-disabled:cursor-progress aria-disabled:opacity-60";
const MAIN = `${BUTTON} bg-tinta text-kertas hover:bg-tinta/90`;
const PLAIN = `${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`;
const NOTE = "mt-2 max-w-xl text-tinta-2";

type Props = { isOn: boolean; isShared: boolean; account: LinkStatus; customerId: string };
type Invite = { bot: string; code: string; minutes: number };

// Menautkan akun Telegram pemilik. isOn: botnya sudah dipasang pengelola aplikasi.
export function TelegramSettings({ isOn, isShared, account, customerId }: Props) {
  if (!isOn) {
    return <p className={NOTE}>Belum disiapkan di sini, jadi Kartu Restu hanya menunggu di halaman Restu. Supaya kartunya bisa datang ke Telegram juga, pengelola aplikasi perlu memasang botnya dulu.</p>;
  }
  if (isShared) {
    return <p className={NOTE}>Toko ini dipakai bersama semua juri, jadi tidak bisa ditautkan ke Telegram satu orang. Coba lewat toko demo milikmu sendiri.</p>;
  }
  return <AccountLink account={account} customerId={customerId} />;
}

function AccountLink({ account, customerId }: Pick<Props, "account" | "customerId">) {
  const act = useOwnerAct(customerId);
  const { isSending, problem, run } = useAction();
  const [invite, setInvite] = useState<Invite | "expired" | null>(null);
  if (account && invite) setInvite(null); // Kodenya sudah terpakai.

  useEffect(() => {
    if (!invite || invite === "expired") return;
    const timer = setTimeout(() => setInvite("expired"), invite.minutes * MINUTE_MS);
    return () => clearTimeout(timer);
  }, [invite]);

  const link = () =>
    run(async () => {
      const answer = await requestInvite();
      if (typeof answer === "string") return answer;
      setInvite(answer);
      return null;
    });
  const unlink = () => run(() => act("telegram/unlink"));

  return (
    <>
      <p className={NOTE}>Kartu yang butuh keputusanmu ikut datang ke Telegram, dengan tombol Setujui dan Tolak. Pertanyaan, pesan massal, dan perubahan nilai tetap diputuskan di Restu.</p>
      {/* Satu elemen untuk semua keadaan, supaya pembaca layar membacakan begitu akunnya tertaut. */}
      <p role="status" className="mt-3 max-w-xl wrap-anywhere">
        {account ? (
          <>
            Tertaut ke akun <strong>{account.name}</strong> sejak {formatWib(account.linkedAt)}.
          </>
        ) : invite === "expired" ? (
          "Tautan tadi sudah lewat waktu. Buat yang baru."
        ) : invite ? (
          "Menunggu kamu menekan Mulai di Telegram…"
        ) : (
          "Belum ada akun yang tertaut."
        )}
      </p>
      {account?.isFailing && (
        <p className="mt-2 max-w-xl text-sm font-semibold text-tolak">
          Kartu terakhir ditolak Telegram, biasanya karena botnya diblokir. Buka blokirnya, lepas tautannya di sini, lalu tautkan lagi.
        </p>
      )}
      <div className="mt-3">
        {invite && invite !== "expired" ? (
          <LinkSteps invite={invite} />
        ) : (
          <button type="button" aria-disabled={isSending} onClick={account ? unlink : link} className={account ? PLAIN : MAIN}>
            {account ? <Unlink size={16} strokeWidth={1.75} aria-hidden /> : <Send size={16} strokeWidth={1.75} aria-hidden />}
            {account ? (isSending ? "Melepas…" : "Lepas tautan") : isSending ? "Menyiapkan tautan…" : "Tautkan Telegram"}
          </button>
        )}
        <Problem text={problem} />
      </div>
    </>
  );
}

// Yang dikerjakan pemilik di Telegram. Halamannya memuat ulang sendiri begitu akunnya tertaut (LiveUpdates).
export function LinkSteps({ invite: { bot, code, minutes } }: { invite: Invite }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => link.current?.focus(), []); // Tombol yang baru ditekan digantikan tautan ini.
  return (
    <div className="grid max-w-xl justify-items-start gap-3">
      <a ref={link} href={`https://t.me/${bot}?start=${code}`} target="_blank" rel="noreferrer" className={MAIN}>
        Buka Telegram <ExternalLink size={16} strokeWidth={1.75} aria-hidden />
      </a>
      <p>Tekan Mulai di chat yang terbuka. Halaman ini berubah sendiri sesudahnya.</p>
      <p>
        Telegram-mu di perangkat lain? Dari sana, kirim pesan ini ke @{bot}:
        <code className="mt-1.5 block w-fit rounded-s border border-garis bg-permukaan px-3 py-2 font-mono text-sm wrap-anywhere select-all">/start {code}</code>
      </p>
      <p className="text-sm text-tinta-2">Tautan ini berlaku {minutes} menit sejak dibuat, untuk satu kali. Jangan dibagikan, karena akun yang membukanya bisa memutuskan kartu tokomu.</p>
    </div>
  );
}

// Tautan baru, atau kalimat sebabnya bila ditolak.
async function requestInvite(): Promise<Invite | string> {
  try {
    const response = await fetch("/api/telegram/link", { method: "POST" });
    const answer = await response.json();
    return response.ok ? answer : answer.error;
  } catch {
    return "Belum terkirim. Periksa sambunganmu, lalu coba lagi.";
  }
}
