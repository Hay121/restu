import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SCRIPTED_SCENARIOS } from "@/agent/llm/demo-script";
import { readStage } from "@/agent/trace/stage";
import { withTenant, type Tx } from "@/db/tenant";
import { SCENARIOS } from "@/domain/demo/scenarios";
import { openDemoStore } from "@/domain/demo/store";
import { env } from "@/lib/env";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { formatWib } from "@/lib/time";
import { Logo } from "@/ui/logo";
import { MessagePage } from "@/ui/message-page";
import { Stage } from "@/ui/stage/stage";
import { StartDemoButton } from "@/ui/start-demo-button";

export const metadata: Metadata = { title: "Panggung Demo" };

async function readDemo(tx: Tx) {
  const store = await openDemoStore(tx);
  return store && { store, view: (await readStage(tx, store.customerId)).view };
}

export default async function DemoPage() {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const demo = session && (await withTenant(session.tenantId, readDemo));
  if (!demo) {
    return (
      <MessagePage
        title="Belum ada toko demo di peramban ini"
        text="Toko demo terhapus otomatis setelah masa berlakunya habis. Kamu bisa membuat yang baru sekarang."
      >
        <StartDemoButton />
      </MessagePage>
    );
  }

  const { store, view } = demo;
  const isScripted = env().LLM_MODE === "fake";
  return (
    <main className="mx-auto w-full max-w-[90rem] px-5 pb-16">
      <Stage initial={view} storeName={store.name} ownerName={store.ownerName} scenarios={isScripted ? SCRIPTED_SCENARIOS : SCENARIOS}>
        <header className="flex flex-wrap items-center gap-x-4">
          <Logo />
          <h1 className="border-l border-garis-kuat pl-4 text-lg font-semibold">{store.name}</h1>
          <p className="text-sm text-tinta-2 lg:ml-auto">
            <span className="max-lg:hidden">Toko contohmu {store.slug}. </span>
            {store.expiresAt && <>Berlaku sampai {formatWib(store.expiresAt)}</>}
          </p>
        </header>
        {isScripted && (
          <p className="rounded-m border border-garis-kuat bg-permukaan px-4 py-2 text-sm">
            <strong>Sedang tanpa AI.</strong> Langkah dan jawabannya dari naskah, hanya untuk teks cepat di bawah ini.
            Harga, stok, dan pesanannya tetap dihitung sungguhan.
          </p>
        )}
      </Stage>
    </main>
  );
}
