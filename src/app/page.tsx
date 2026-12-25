import { Bot } from "lucide-react";
import { Suspense } from "react";
import { readDemoVideo } from "@/lib/demo-video";
import { DemoVideo } from "@/ui/demo-video";
import { JudgeCodeForm } from "@/ui/judge-code-form";
import { LandingCaption } from "@/ui/landing-caption";
import { Logo } from "@/ui/logo";
import { StampMark } from "@/ui/stamp-mark";
import { StartDemoButton } from "@/ui/start-demo-button";

export default function HomePage() {
  const video = readDemoVideo(process.env.DEMO_VIDEO_URL);
  return (
    <main className="@container mx-auto w-full max-w-6xl px-5 pt-4 pb-16">
      <Logo />
      <Suspense>
        <LandingCaption />
      </Suspense>

      <section className={`mt-8 grid max-w-2xl items-start gap-12 md:mt-16 ${video ? "xl:max-w-none xl:grid-cols-[1fr_30rem]" : ""}`}>
        <div>
          <h1 className="text-2xl font-bold @max-3xs:text-xl md:text-3xl">
            Agen AI yang mengurus pesanan toko chat, dan selalu minta restu untuk keputusan penting
          </h1>
          <p className="mt-4 text-lg text-tinta-2">
            Restu membalas pelanggan, membuat tagihan, dan memesan kurir. Untuk diskon besar atau pengembalian uang, ia
            berhenti dan menunggu keputusanmu.
          </p>
          <div className="mt-8">
            <StartDemoButton />
          </div>
          <p className="mt-4 text-sm text-tinta-2">
            Tanpa daftar. Kamu mendapat toko contoh sendiri, yang nanti terhapus otomatis. Jangan masukkan data pribadi
            asli.
          </p>
          {process.env.HAS_JUDGE_CODE && (
            <details className="mt-2 text-sm">
              <summary className="min-h-11 cursor-pointer content-center font-semibold">Punya Kode Juri?</summary>
              <p className="mb-3 text-tinta-2">Kodenya membuka satu toko yang dipakai bersama oleh para juri.</p>
              <JudgeCodeForm />
            </details>
          )}
        </div>
        {video && <DemoVideo {...video} />}
      </section>

      <section aria-label="Cara Restu bekerja" className="mt-16 grid grid-cols-1 gap-12 md:mt-24 lg:grid-cols-3 lg:gap-8">
        <Room title="Bekerja mandiri" text="Pesanan biasa selesai tanpa menunggumu, dari ongkir sampai tautan bayar.">
          <CustomerChat />
        </Room>
        <Room title="Minta restu" text="Yang melewati batasmu berhenti di sini sampai kamu memutuskan.">
          <ApprovalSlip />
        </Room>
        <Room title="Semua terekam" text="Tiap langkah punya alasan dan pelaku yang bisa kamu periksa kapan saja.">
          <Trail />
        </Room>
      </section>
    </main>
  );
}

function Room({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <article className="flex flex-col">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mt-2 mb-6 text-tinta-2">{text}</p>
      {children}
    </article>
  );
}

// Tiga contoh di bawah memakai rasa visual tiga ruang di PRD §7.1: chat pelanggan, meja pemilik, dan Jejak.
function CustomerChat() {
  return (
    <div className="flex grow flex-col gap-3 rounded-l border border-garis bg-permukaan p-4">
      <p className="mr-8 self-start rounded-l rounded-bl-none bg-manual-lembut px-4 py-2">
        Kak, Halimun 2 bungkus ya, kirim ke Tebet
      </p>
      <p className="ml-8 self-end rounded-l rounded-br-none bg-agen-lembut px-4 py-2">
        Siap, Kak Sari. Totalnya Rp182.000 sudah dengan ongkir. Ini tautan bayarnya.
      </p>
      <p className="flex items-center gap-1 self-end text-sm font-semibold text-agen">
        <Bot size={16} strokeWidth={1.75} aria-hidden /> Otomatis
      </p>
    </div>
  );
}

function ApprovalSlip() {
  return (
    <div className="relative grow rounded-m border border-garis bg-permukaan p-4 pb-20 shadow-kartu">
      <p className="text-lg font-semibold">Restu minta izin: beri diskon 20% untuk Dimas</p>
      <p className="mt-2 text-tinta-2">Harga barang turun dari Rp425.000 menjadi Rp340.000. Batas otomatismu 10%.</p>
      <div className="absolute right-4 -bottom-3">
        <StampMark isApproved name="Rina" time="14.02 WIB" animation="later" />
      </div>
    </div>
  );
}

function Trail() {
  const steps = [
    ["14.01", "Diskon 20% melewati batas 10%"],
    ["14.01", "Minta restu ke Rina"],
    ["14.02", "Direstui Rina"],
    ["14.02", "Balasan terkirim ke Dimas"],
  ];
  return (
    <ol className="grow space-y-2 rounded-s bg-jejak-latar p-4 @max-3xs:p-2 font-mono text-sm text-jejak-teks">
      {steps.map(([time, text]) => (
        <li key={text} className="flex gap-3">
          <span className="text-jejak-redup">{time}</span>
          {text}
        </li>
      ))}
    </ol>
  );
}
