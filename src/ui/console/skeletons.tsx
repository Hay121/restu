import type { ReactNode } from "react";
import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { Printout } from "@/ui/paper/printout";
import { TypingDots } from "@/ui/typing-dots";
import { Fence } from "./fence";
import { Page } from "./page";

type Props = {
  title: string;
  back?: { href: string; label: string };
  hasNote?: boolean; // Halamannya punya keterangan di bawah judulnya.
  children: ReactNode;
};

// Bentuk halaman konsol selama isinya dibaca. Susunan dan bahannya sama dengan isinya, jadi tidak ada yang melompat.
const Skeleton = ({ title, back, hasNote = false, children }: Props) => (
  <Page title={title} back={back} note={hasNote && <span aria-hidden className="mt-2 block h-10 w-4/5 rounded-s bg-tinta/12" />}>
    <Opening title={title} />
    <div aria-hidden className="motion-safe:animate-pulse">
      {children}
    </div>
  </Page>
);

const Opening = ({ title }: { title: string }) => (
  <p role="status" className="sr-only">
    Membuka {title}…
  </p>
);

const Heading = () => <div className="h-7 w-40 rounded-s bg-tinta/15" />;
const Lines = () => (
  <>
    <div className="h-4 w-3/4 rounded-s bg-garis" />
    <div className="mt-2.5 h-4 w-1/2 rounded-s bg-garis" />
  </>
);

// Nota yang menunggu keputusan: sobekannya, judulnya, jumlahnya, lalu kedua tombolnya.
const Card = ({ className = "" }: { className?: string }) => (
  <div className={`shadow-kertas ${className}`}>
    <div className="h-12 bg-tunggu-isi/60" />
    <div className="lubang-atas h-2.5 bg-kertas" />
    <div className="bg-kertas px-5 pt-3 pb-14">
      <Lines />
      <div className="mt-9 ml-auto h-9 w-3/5 rounded-s bg-garis" />
      <div className="mt-6 h-13 rounded-m bg-restu/30" />
      <div className="mt-3 h-13 rounded-m border-[1.5px] border-garis" />
    </div>
  </div>
);

const Deck = () => (
  <div aria-hidden className="-mx-4 mt-3 flex gap-3.5 overflow-hidden px-4 pt-1 pb-3 motion-safe:animate-pulse sm:-mx-5 sm:mt-5 sm:px-5 lg:-mx-9 lg:gap-9 lg:px-9">
    {[1, 2, 3].map((card) => (
      <Card key={card} className="shrink-0 basis-[calc(100%-2.375rem)] sm:basis-85 @4xl:shrink @4xl:grow @4xl:basis-0" />
    ))}
  </div>
);

// Restu sudah berdiri di tempatnya, dan sapaannya masih disusun.
export const HomeSkeleton = () => (
  <main id="isi" tabIndex={-1} className="@container w-full max-w-[80rem] px-4 pt-2 pb-14 outline-none sm:px-5 lg:px-9 lg:pt-3">
    <Opening title="Beranda" />
    <div className="flex items-end gap-4 sm:gap-6">
      <Restu className="h-22 shrink-0 sm:h-28 @max-xs:hidden" />
      <Bubble className="mb-1.5 px-6 py-6">
        <TypingDots className="bg-tinta" />
      </Bubble>
    </div>
    <Deck />
  </main>
);

export const ApprovalsSkeleton = () => (
  <Page title="Kotak Restu">
    <Opening title="Kotak Restu" />
    <div aria-hidden className="mt-3 h-13 rounded-m bg-tinta/12 sm:w-90" />
    <Deck />
  </Page>
);

export const MissionSkeleton = () => (
  <Skeleton title="Misi" hasNote>
    <div className="mt-4 grid items-start gap-x-9 gap-y-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="bg-kertas px-5 py-6 shadow-kertas">
        <Lines />
        <div className="mt-6 grid gap-4 border-t-2 border-dashed border-garis pt-6">
          {["w-4/5", "w-3/5", "w-3/4", "w-1/2"].map((width) => (
            <div key={width} className="flex items-center gap-3">
              <span className="size-5 rounded-[3px] border-2 border-garis" />
              <span className={`h-4 rounded-s bg-garis ${width}`} />
            </div>
          ))}
        </div>
      </div>
      <Card />
    </div>
  </Skeleton>
);

export const MandateSkeleton = () => (
  <Skeleton title="Batas Kuasa">
    <div className="mt-13 grid gap-x-11 gap-y-10 @3xl:grid-cols-[20rem_minmax(0,1fr)]">
      <div>
        <Heading />
        <div className="mx-auto mt-14 grid size-38 place-items-center rounded-full bg-tinta/70 lg:[@media(max-height:50rem)]:size-30">
          <div className="size-3/5 rounded-full bg-kertas/40" />
        </div>
      </div>
      <div>
        <Heading />
        <div className="mt-3 bg-kertas px-5 pt-6 pb-20 shadow-kertas @3xl:px-7">
          <Lines />
          <div className="-mx-5 mt-14 flex h-11 @3xl:-mx-7">
            <span className="grow bg-agen/35" />
            <span className="grow-2 bg-tunggu-isi/45" />
            <span className="grow-2 bg-tolak/35" />
          </div>
        </div>
      </div>
    </div>
  </Skeleton>
);

export const AuditSkeleton = () => (
  <Skeleton title="Audit" back={{ href: "/jejak", label: "Jejak" }} hasNote>
    <div className="mt-4 grid items-start gap-x-8 gap-y-5 @4xl:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="grid gap-5">
        <div className="h-32 bg-kertas p-5 shadow-kertas @4xl:h-56">
          <Lines />
        </div>
        <div className="h-15 rounded-m bg-tinta/12" />
      </div>
      <Printout>
        {["w-1/2", "w-3/5", "w-2/5", "w-1/2", "w-3/5", "w-2/5"].map((width, index) => (
          <div key={index} className="-mx-2 flex h-15 items-center gap-4 px-3 even:bg-arsip-tua">
            <span className="h-7 w-10 rounded-full border-2 border-arsip-garis bg-kertas/60" />
            <span className={`h-4 rounded-s bg-arsip-teks/25 ${width}`} />
          </div>
        ))}
      </Printout>
    </div>
  </Skeleton>
);

const PICKETS = Array.from({ length: 10 }, () => ({ name: "", state: "untested" as const }));

export const BoundarySkeleton = () => (
  <Skeleton title="Uji Batas" back={{ href: "/batas-kuasa", label: "Batas Kuasa" }} hasNote>
    <div className="mt-5 @3xl:mr-82">
      <Fence pickets={PICKETS} current={-1} isTrying={false} />
    </div>
    <div className="mt-20 grid gap-x-10 gap-y-9 @3xl:grid-cols-2">
      {[1, 2, 3, 4].map((attack) => (
        <div key={attack} className="flex gap-3">
          <span className="size-11 shrink-0 rounded-full bg-tinta/15" />
          <span className="h-28 grow rounded-l rounded-tl-none bg-tinta/70" />
        </div>
      ))}
    </div>
  </Skeleton>
);

export const SettingsSkeleton = () => (
  <Skeleton title="Pengaturan">
    <div className="mt-4 grid gap-x-10 gap-y-9 @3xl:grid-cols-2">
      <div>
        <Heading />
        <div className="mt-3 h-36 bg-tinta/70" />
        <div className="h-56 bg-kertas p-5 shadow-kertas">
          <Lines />
        </div>
      </div>
      <div>
        <Heading />
        <div className="mt-3 h-40 bg-kertas p-5 shadow-kertas">
          <Lines />
        </div>
      </div>
    </div>
  </Skeleton>
);

export const OrdersSkeleton = () => (
  <Skeleton title="Pesanan">
    <div className="mt-3 h-25 max-w-xl rounded-m bg-tinta/12 @xl:h-13" />
    <div className="mt-7 grid gap-8 @4xl:grid-cols-2">
      <div>
        <Heading />
        <div className="mt-24 grid grid-cols-2 gap-x-5">
          {[1, 2].map((box) => (
            <div key={box} className="dus h-56 px-3 pt-7 pb-4">
              <div className="h-full bg-salinan p-4">
                <div className="h-4 w-3/4 rounded-s bg-tinta/12" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div>
        <Heading />
        <div className="mt-3 divide-y-[1.5px] divide-garis bg-kertas shadow-kertas">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="px-5 py-6">
              <Lines />
            </div>
          ))}
        </div>
      </div>
    </div>
  </Skeleton>
);

export const OrderSkeleton = () => (
  <Skeleton title="Rincian pesanan" back={{ href: "/pesanan", label: "Pesanan" }}>
    <div className="mt-6 flex justify-around">
      {[1, 2, 3, 4, 5].map((step) => (
        <div key={step} className="size-11 rounded-full bg-tinta/12 @xl:size-16" />
      ))}
    </div>
    <div className="mt-14 grid gap-x-10 gap-y-8 @4xl:grid-cols-[1.1fr_1fr]">
      <div className="h-112 bg-kertas p-5 shadow-kertas">
        <Lines />
      </div>
      <div className="h-56 bg-salinan shadow-kertas" />
    </div>
  </Skeleton>
);

export const CatalogSkeleton = () => (
  <Skeleton title="Katalog" back={{ href: "/pesanan", label: "Pesanan" }} hasNote>
    {[1, 2].map((shelf) => (
      <div key={shelf} className="mt-7">
        <Heading />
        <div className="papan-rak mt-24" />
        <div className="-mt-2.5 grid grid-cols-2 gap-x-3 px-1.5 @2xl:grid-cols-3 @4xl:grid-cols-5">
          {[1, 2, 3, 4, 5].map((tag) => (
            <div key={tag} className="h-32 bg-kertas p-3 shadow-kertas nth-[n+3]:hidden @2xl:nth-3:block @4xl:nth-[n+3]:block">
              <Lines />
            </div>
          ))}
        </div>
      </div>
    ))}
  </Skeleton>
);

export const CustomerSkeleton = () => (
  <Skeleton title="Profil pelanggan" back={{ href: "/pelanggan", label: "Pelanggan" }}>
    <div className="mt-4 grid gap-x-10 gap-y-8 @2xl:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="h-88 bg-kertas p-5 shadow-kertas">
        <div className="mb-5 h-36 w-28 bg-garis" />
        <Lines />
      </div>
      <div>
        <Heading />
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
          {[1, 2, 3].map((slip) => (
            <div key={slip} className="h-28 bg-kertas p-5 shadow-kertas">
              <Lines />
            </div>
          ))}
        </div>
      </div>
    </div>
  </Skeleton>
);
