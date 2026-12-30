import type { Metadata } from "next";
import { cookies } from "next/headers";
import { tourReason } from "@/agent/llm/status";
import { readMandate } from "@/agent/mandate/view";
import { readStage } from "@/agent/trace/stage";
import { readTenant, type Tx } from "@/db/tenant";
import { listGuide } from "@/domain/demo/scenarios";
import { openDemoStore } from "@/domain/demo/store";
import { env } from "@/lib/env";
import { isPresenting } from "@/lib/presentation";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { formatWib } from "@/lib/time";
import { Logo } from "@/ui/logo";
import { zonesOf } from "@/ui/mandate/zones";
import { NoStore } from "@/ui/no-store";
import { Stage } from "@/ui/stage/stage";
import { TOUR_REASONS } from "@/ui/tour/reasons";
import { TourLink } from "@/ui/tour/tour-link";

export const metadata: Metadata = { title: "Panggung Demo" };

async function readDemo(tx: Tx) {
  const store = await openDemoStore(tx);
  if (!store) return null;
  const { actions, settings } = await readMandate(tx);
  const limit = actions.filter(({ name }) => name === "apply_discount").flatMap((row) => zonesOf(row, settings));
  return { store, limit, view: (await readStage(tx, store.customerId)).view };
}

export default async function DemoPage({ searchParams }: PageProps<"/demo">) {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const demo = session && (await readTenant(session.tenantId, readDemo));
  if (!demo) return <NoStore />;

  const { store, limit, view } = demo;
  const problem = await tourReason(session.tenantId);
  return (
    <main data-panggung>
      <h1 className="sr-only">Panggung Demo {store.name}</h1>
      <Stage
        initial={view}
        storeName={store.name}
        ownerName={store.ownerName}
        isShared={store.isShared}
        guide={listGuide({ mayAttachProof: env().FEATURE_TRANSFER_PROOF })}
        limit={limit}
        isPresenting={isPresenting(await searchParams)}
        about={`${store.isShared ? "Toko bersama juri." : `Toko demo ${store.slug}.`}${store.expiresAt ? ` Berlaku sampai ${formatWib(store.expiresAt)}.` : ""}`}
        header={<Logo />}
      >
        {env().LLM_MODE === "fake" && (
          <p className="shrink-0 bg-arsip px-5 py-1 text-center text-sm">
            <strong>Sedang tanpa AI.</strong> Jawabannya dari naskah
            <span className="max-lg:sr-only"> dan hanya untuk contoh pesan yang sudah terisi. Harga, stok, dan pesanannya tetap dihitung sungguhan</span>.
          </p>
        )}
        {problem && (
          <p className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 bg-arsip px-5 text-sm max-lg:pt-1.5">
            <span>
              <strong>{TOUR_REASONS[problem]}</strong> Pesan dan perintah baru mungkin belum dijawab.
            </span>
            <TourLink />
          </p>
        )}
      </Stage>
    </main>
  );
}
