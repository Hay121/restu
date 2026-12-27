"use client";

import { ExternalLink, Send, Unlink } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LinkStatus } from "@/domain/telegram/link";
import { formatWib } from "@/lib/time";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { TelegramPhone, type PhoneState } from "./telegram-phone";
import { useOwnerAct } from "./use-owner-act";

const MINUTE_MS = 60_000;

type Props = { isOn: boolean; isShared: boolean; account: LinkStatus; customerId: string };
type Invite = { bot: string; code: string; minutes: number };

// Menautkan akun Telegram pemilik. isOn: botnya sudah dipasang pengelola aplikasi.
export function TelegramSettings({ isOn, isShared, account, customerId }: Props) {
  if (!isOn) {
    return (
      <Sheet phone="off" status="Belum disiapkan di sini, jadi Kartu Restu hanya menunggu di halaman Restu.">
        <p className="text-tinta-2">Supaya kartunya bisa datang ke Telegram juga, pengelola aplikasi perlu memasang botnya dulu.</p>
      </Sheet>
    );
  }
  if (isShared) {
    return (
      <Sheet phone="off" status="Toko ini dipakai bersama semua juri, jadi tidak bisa ditautkan ke Telegram satu orang.">
        <p className="text-tinta-2">Coba lewat toko demo milikmu sendiri.</p>
      </Sheet>
    );
  }
  return <AccountLink account={account} customerId={customerId} />;
}

// Keadaannya di samping gambar ponselnya, lalu penjelasan dan tombolnya. Kalimat keadaannya satu elemen untuk semua keadaan,
// supaya pembaca layar membacakan begitu akunnya tertaut.
const Sheet = ({ phone, status, children }: { phone: PhoneState; status: ReactNode; children: ReactNode }) => (
  <div className="mt-3 bg-kertas px-5 pt-4 pb-5 shadow-kertas">
    <div className="mb-3 flex flex-col items-start gap-x-4 gap-y-2 @3xs:flex-row @3xs:items-center">
      <TelegramPhone state={phone} className="h-28 shrink-0" />
      <p role="status" className="min-w-0 text-lg leading-snug font-extrabold wrap-anywhere">
        {status}
      </p>
    </div>
    {children}
  </div>
);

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
    <Sheet phone={account ? (account.isFailing ? "failing" : "linked") : "empty"} status={statusOf(account, invite)}>
      {account?.isFailing && (
        <p className="mb-3 font-semibold text-tolak">Kartu terakhir ditolak Telegram, biasanya karena botnya diblokir. Buka blokirnya, lepas tautannya di sini, lalu tautkan lagi.</p>
      )}
      {invite && invite !== "expired" ? (
        <LinkSteps invite={invite} />
      ) : (
        <>
          <p className="mb-4 text-tinta-2">
            Kartu yang butuh keputusanmu ikut datang ke Telegram, dengan tombol Setujui dan Tolak. Pertanyaan, pesan massal, dan perubahan nilai tetap diputuskan di Restu.
          </p>
          <button type="button" aria-disabled={isSending} onClick={account ? unlink : link} className={`tombol ${account ? "tombol-polos tombol-kecil" : ""}`}>
            {account ? <Unlink size={17} strokeWidth={2} aria-hidden /> : <Send size={19} strokeWidth={2} aria-hidden />}
            {account ? (isSending ? "Melepas…" : "Lepas tautan") : isSending ? "Menyiapkan tautan…" : "Tautkan Telegram"}
          </button>
        </>
      )}
      <Problem text={problem} />
    </Sheet>
  );
}

function statusOf(account: LinkStatus, invite: Invite | "expired" | null): ReactNode {
  if (account) {
    return (
      <>
        Tertaut ke akun {account.name} <span className="block text-base font-medium text-tinta-2">sejak {formatWib(account.linkedAt)}.</span>
      </>
    );
  }
  if (invite === "expired") return "Tautan tadi sudah lewat waktu. Buat yang baru.";
  return invite ? "Menunggu kamu menekan Mulai di Telegram…" : "Belum ada akun yang tertaut.";
}

// Yang dikerjakan pemilik di Telegram. Halamannya memuat ulang sendiri begitu akunnya tertaut (LiveUpdates).
export function LinkSteps({ invite: { bot, code, minutes } }: { invite: Invite }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => link.current?.focus(), []); // Tombol yang baru ditekan digantikan tautan ini.
  return (
    <div className="grid justify-items-start gap-3">
      <a ref={link} href={`https://t.me/${bot}?start=${code}`} target="_blank" rel="noreferrer" className="tombol">
        Buka Telegram <ExternalLink size={19} strokeWidth={2} aria-hidden />
      </a>
      <p className="font-bold">Tekan Mulai di chat yang terbuka. Halaman ini berubah sendiri sesudahnya.</p>
      <p>
        Telegram-mu di perangkat lain? Dari sana, kirim pesan ini ke @{bot}:
        <code className="mt-1.5 block w-fit rounded-m bg-air px-3.5 py-2.5 font-mono text-sm wrap-anywhere select-all">/start {code}</code>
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
