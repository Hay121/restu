"use client";

import type { StageView } from "@/agent/trace/stage";
import { QuietChat, StoreEmblem } from "@/ui/art/scenes";
import { Avatar } from "@/ui/avatar";
import { Composer, type ComposerProps } from "./composer";
import { ChatMessage, CustomerMessage, ExampleMessage, Typing } from "./message";
import { hasReceipt } from "./message-links";
import { FixedRole, QuickRoles, RolePicker, type Role } from "./role";

type Props = ComposerProps & {
  storeName: string;
  chat: StageView["chat"];
  isTakenOver: boolean;
  isPaused: boolean;
  activity: StageView["activity"];
  isLoading: boolean;
  isSlow: boolean;
  outgoing?: string | null; // Pesan yang baru ditekan "Kirim" dan belum dijawab server.
  emptyHint?: string;
  example?: { text: string; onUse: () => void }; // Ditawarkan selama obrolannya masih kosong.
  role?: Role; // Tanpa ini pelanggannya tidak bisa diganti, seperti di Mode Tur.
  isReplay?: boolean; // Mode Tur. Di layar pendek, obrolannya memakai tempat kotak tulis yang tidak dipakai.
};

// Ponsel pelanggan (PRD §7.9). Di laptop tergeletak di atas meja lengkap dengan bingkainya. Di ponsel sungguhan bingkainya
// dilepas dan obrolannya memenuhi layar: kepala tokonya di kiri, dan siapa kamu di kanan.
export function Phone({ storeName, chat, isTakenOver, isPaused, activity, isLoading, isSlow, outgoing = null, emptyHint = "Tulis pesanmu seperti di aplikasi chat.", example, role, isReplay = false, ...composer }: Props) {
  const { customerName, draft } = composer;
  const lastReceipt = chat.findLastIndex(({ sender, text }) => sender !== "customer" && hasReceipt(text));
  return (
    <section aria-label={`Ponsel ${customerName}`} className="@container flex h-full min-h-0 flex-col">
      <div className="flex min-h-13 items-center justify-between gap-2 max-lg:hidden">
        <h2 className="text-xl font-extrabold">Pelanggan</h2>
        {role && <QuickRoles {...role} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col max-lg:grid max-lg:grid-cols-1 max-lg:grid-rows-[auto_auto_auto_minmax(0,1fr)_auto] max-lg:overflow-hidden max-lg:rounded-t-[1.375rem] max-lg:bg-air max-lg:@xs:grid-cols-[minmax(0,1fr)_fit-content(46%)] max-lg:@xs:grid-rows-[auto_auto_minmax(0,1fr)_auto] lg:rounded-[2.5rem] lg:bg-tinta lg:p-2.5 lg:pt-0 lg:text-kertas lg:shadow-angkat">
        <div className="flex min-w-0 items-center gap-2.5 max-lg:bg-kertas max-lg:px-3.5 max-lg:pt-2.5 max-lg:pb-1.5 max-lg:@xs:col-start-2 max-lg:@xs:row-start-1 max-lg:@xs:pl-0 lg:min-h-15 lg:px-3 lg:pt-1">
          <span className="max-lg:hidden">
            <Avatar name={customerName} size="s" />
          </span>
          {role ? <RolePicker {...role} /> : <FixedRole name={customerName} />}
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.875rem] rounded-t-[1.25rem] bg-air text-tinta max-lg:contents">
          <header className="flex min-h-15 items-center gap-2.5 bg-kertas py-2 pr-2 pl-3.5 max-lg:@xs:col-start-1 max-lg:@xs:row-start-1">
            <StoreEmblem className="size-9 shrink-0 @sm:size-10" />
            <div className="min-w-0">
              <p className="truncate leading-tight font-bold">{storeName}</p>
              <p className="truncate text-xs text-tinta-2">{isTakenOver ? "Dilayani pemilik toko" : isPaused ? "Restu sedang dijeda" : "Dilayani Restu, asisten AI"}</p>
            </div>
          </header>
          <p id="catatan-demo" className={`bg-arsip px-2 py-1 text-center text-xs text-balance text-arsip-teks max-lg:col-span-full ${isReplay ? "hidden" : ""}`}>
            Ini demo. Jangan tulis alamat atau nomor aslimu.
          </p>
          {/* Dibalik supaya selalu menempel ke pesan terbaru tanpa JavaScript. */}
          <div className="panel-gulung flex min-h-0 flex-1 flex-col-reverse max-lg:col-span-full max-lg:row-start-4 max-lg:@xs:row-start-3" tabIndex={0} role="log" aria-label="Percakapan">
            {chat.length === 0 && outgoing === null ? (
              <div className="flex shrink-0 grow flex-col px-3 py-3">
                {/* Di layar yang pendek gambarnya mengalah lebih dulu, lalu kalimatnya, supaya tidak ada yang tampil terpotong. */}
                <div className="grow basis-0 [container-type:size]">
                  <div className="mx-auto hidden h-full max-w-68 flex-col justify-center text-center [@container(min-height:5rem)]:flex">
                    <QuietChat className="mx-auto mb-3 hidden w-40 [@container(min-height:10rem)]:block" />
                    <p className="font-bold">{isLoading ? "Membuka percakapan…" : "Belum ada percakapan."}</p>
                    {!isLoading && <p className="mt-0.5 text-sm text-tinta-2">{example ? "Pakai contoh di bawah, atau tulis pesanmu sendiri." : emptyHint}</p>}
                  </div>
                </div>
                {example && !isLoading && <ExampleMessage {...example} />}
              </div>
            ) : (
              <div className="flex shrink-0 flex-col px-3 py-3 text-[0.9375rem] leading-snug">
                {chat.map((message, index) => (
                  <ChatMessage key={message.id} {...message} isFirst={message.sender !== chat[index - 1]?.sender} isPaid={index < lastReceipt} />
                ))}
                {outgoing !== null && <CustomerMessage text={outgoing} isFirst={chat.at(-1)?.sender !== "customer"} />}
                {(activity === "working" || activity === "stopping") && <Typing activity={activity} isSlow={isSlow} />}
              </div>
            )}
          </div>
          <div className={isReplay && draft === "" ? "max-lg:hidden lg:[@media(max-height:46rem)]:hidden" : "max-lg:contents"}>
            <Composer {...composer} />
          </div>
        </div>
      </div>
    </section>
  );
}
