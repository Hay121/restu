import { Suspense } from "react";
import { readDemoVideo } from "@/lib/demo-video";
import { DemoVideo } from "@/ui/demo-video";
import { JudgeCodeForm } from "@/ui/judge-code-form";
import { LandingCaption } from "@/ui/landing-caption";
import { Chores } from "@/ui/landing/chores";
import { Playground } from "@/ui/landing/playground";
import { ThreeAnswers } from "@/ui/landing/three-answers";
import { Logo } from "@/ui/logo";
import { StartDemoButton } from "@/ui/start-demo-button";

export default function HomePage() {
  const video = readDemoVideo(process.env.DEMO_VIDEO_URL);
  return (
    // overflow-x-clip: rangkap nota yang berangkat ke pinggir layar tidak boleh membuat halamannya bisa digeser ke samping.
    // scroll-mb: di ponsel, yang difokus lewat Tab tidak bersembunyi di balik bilah "Coba demo".
    // min-height dan max-height: di laptop yang layarnya pendek, judulnya mengecil dan yang bisa ditunda disembunyikan, supaya tombol di notanya kelihatan tanpa menggulir.
    <main className="mx-auto w-full max-w-[82rem] overflow-x-clip px-4.5 pt-1 pb-10 max-md:**:scroll-mb-28 md:px-10">
      <section className="grid gap-x-7 lg:grid-cols-[3.61fr_1fr] lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-x-8">
            <Logo />
            <Suspense>
              <LandingCaption />
            </Suspense>
          </div>
          <h1 className="text-[2.0625rem]/[1.07] font-extrabold tracking-[-0.04em] text-pretty max-[23.5rem]:text-[1.875rem]/[1.07] md:text-[2.6rem]/[1.05] md:text-balance min-[56rem]:max-lg:text-4xl/[1.04] lg:text-[clamp(2.4rem,3.75vw,3rem)]/[1.04] xl:text-3xl/[1.04] xl:[@media(min-height:47rem)]:text-[3.25rem]/[1.04]">
            <span className="md:block">Pesanan chat diurus Restu.</span> <span className="md:block">Keputusan penting menunggu capmu.</span>
          </h1>
          {/* Di ponsel sependek mungkin, supaya mistar di notanya sudah terlihat tanpa menggulir. */}
          <p className="mt-2 md:text-[1.0625rem] xl:[@media(max-height:47rem)]:in-[main:has(#pembuka)]:hidden">
            <span className="md:hidden">Agen AI untuk yang berjualan lewat chat.</span>
            <span className="max-md:hidden">Agen AI yang membalas chat, membuat tagihan, dan memesan kurir untuk tokomu.</span>
          </p>
        </div>
        <TryBar />
      </section>

      <Playground />
      <Chores />
      <ThreeAnswers />
      <Closing video={video} />
    </main>
  );
}

// Di ponsel menetap di dasar layar, sejangkauan ibu jari. Bila hurufnya dibesarkan, yang tersisa di sana hanya tombolnya.
const BAR =
  "max-md:@container max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:grid max-md:grid-cols-[auto_1fr] max-md:items-center max-md:gap-x-3.5 max-md:bg-tinta max-md:px-4 max-md:pt-2.5 max-md:pb-[calc(0.5rem+env(safe-area-inset-bottom))] max-md:text-kertas";

const TryBar = () => (
  <div id="bilah-coba" className={`${BAR} md:mt-5 md:flex md:items-center md:gap-x-6 lg:mt-0 lg:block`}>
    <StartDemoButton className="w-full whitespace-nowrap max-md:tombol-polos max-md:px-5 md:text-xl" />
    <p className="text-sm max-md:leading-snug max-md:@max-2xs:hidden md:max-w-md lg:mt-2">
      <span className="md:hidden">Tanpa daftar, dapat toko demo sendiri.</span>
      <span className="max-md:hidden">Tanpa daftar. Kamu mendapat toko demo sendiri, yang nanti terhapus otomatis. Jangan masukkan data pribadi asli.</span>
    </p>
  </div>
);

// Ajakan terakhir. Di ponsel tombolnya sudah menetap di dasar layar.
const Closing = ({ video }: { video: ReturnType<typeof readDemoVideo> }) => (
  <div className="mt-16 flex flex-wrap items-center gap-x-10 gap-y-6 lg:mt-24">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 max-md:hidden">
      <StartDemoButton className="text-xl" />
      <p className="max-w-80 text-lg leading-snug font-bold">Tiga babak: Sari memesan, Dimas menawar, lalu kamu memutuskan.</p>
    </div>
    {video && <DemoVideo {...video} />}
    <div className="text-sm">
      <p className="md:hidden">Toko demomu nanti terhapus otomatis. Jangan masukkan data pribadi asli.</p>
      {process.env.HAS_JUDGE_CODE && (
        <details>
          <summary className="min-h-11 w-fit cursor-pointer content-center font-bold underline decoration-[1.5px] underline-offset-4">Punya Kode Juri?</summary>
          <p className="mb-3">Kodenya membuka satu toko yang dipakai bersama oleh para juri.</p>
          <JudgeCodeForm />
        </details>
      )}
    </div>
  </div>
);
