import type { ReactNode } from "react";
import { Page } from "./page";

// Bentuk halaman pesanan dan katalog selama isinya dibaca. Susunannya sama dengan isinya, jadi tidak ada yang melompat.
const Skeleton = ({ title, back, children }: { title: string; back?: { href: string; label: string }; children: ReactNode }) => (
  <Page title={title} back={back}>
    <p role="status" className="sr-only">
      Membuka {title}…
    </p>
    <div aria-hidden className="motion-safe:animate-pulse">
      {children}
    </div>
  </Page>
);

const Heading = () => <div className="h-7 w-40 rounded-s bg-tinta/15" />;
const Lines = () => (
  <>
    <div className="h-4 w-3/4 rounded-s bg-garis" />
    <div className="mt-2.5 h-4 w-1/2 rounded-s bg-garis" />
  </>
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
  <Skeleton title="Katalog">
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
