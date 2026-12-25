import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { readStage } from "@/agent/trace/stage";
import { readTenant, type Tx } from "@/db/tenant";
import { listGuide, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { openDemoStore } from "@/domain/demo/store";
import { env } from "@/lib/env";
import { isPresenting } from "@/lib/presentation";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { formatWib } from "@/lib/time";
import { Logo } from "@/ui/logo";
import { NoStore } from "@/ui/no-store";
import { Stage } from "@/ui/stage/stage";

export const metadata: Metadata = { title: "Panggung Demo" };

async function readDemo(tx: Tx) {
  const store = await openDemoStore(tx);
  return store && { store, view: (await readStage(tx, store.customerId)).view };
}

export default async function DemoPage({ searchParams }: PageProps<"/demo">) {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const demo = session && (await readTenant(session.tenantId, readDemo));
  if (!demo) return <NoStore />;

  const { store, view } = demo;
  return (
    <main className="mx-auto w-full max-w-[90rem] px-5 pb-16">
      <Stage
        initial={view}
        storeName={store.name}
        ownerName={store.ownerName}
        isShared={store.isShared}
        guide={listGuide({ mayAttachProof: env().FEATURE_TRANSFER_PROOF })}
        missions={MISSION_TEMPLATES}
        isPresenting={isPresenting(await searchParams)}
        header={
          // Nama toko yang panjang dipotong, bukan turun ke baris sendiri. Di layar lebar kepalanya selalu satu baris.
          <header className="flex flex-wrap items-center gap-x-4 lg:flex-nowrap">
            <Logo />
            <h1 title={store.name} className="min-w-0 truncate border-l border-garis-kuat pl-4 text-lg font-semibold max-sm:flex-1 max-sm:basis-32">
              {store.name}
            </h1>
            <p className="text-sm text-tinta-2 lg:ml-auto lg:shrink-0">
              {store.isShared ? "Toko bersama juri" : <span className="max-2xl:hidden">Toko contohmu {store.slug}. </span>}
              {store.expiresAt && (
                <>
                  <span className="max-sm:hidden">Berlaku sampai</span>
                  <span className="sm:hidden">Sampai</span> {formatWib(store.expiresAt)}
                </>
              )}
            </p>
            <Link href="/beranda" className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold underline underline-offset-4">
              Buka konsol
            </Link>
          </header>
        }
      >
        {env().LLM_MODE === "fake" && (
          <p className="rounded-m border border-garis-kuat bg-permukaan px-4 py-2 text-sm">
            <strong>Sedang tanpa AI.</strong> Langkah dan jawabannya dari naskah, hanya untuk teks di Panduan. Angka diskon dan jumlah jamnya boleh diganti.
            Harga, stok, dan pesanannya tetap dihitung sungguhan.
          </p>
        )}
      </Stage>
    </main>
  );
}
