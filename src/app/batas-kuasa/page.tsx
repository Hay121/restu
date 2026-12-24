import type { Metadata } from "next";
import { cookies } from "next/headers";
import { readMandate } from "@/agent/mandate/view";
import { withTenant, type Tx } from "@/db/tenant";
import { openDemoStore } from "@/domain/demo/store";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { Logo } from "@/ui/logo";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { NoStore } from "@/ui/no-store";

export const metadata: Metadata = { title: "Batas Kuasa" };

async function readPage(tx: Tx) {
  const store = await openDemoStore(tx);
  return store && { storeName: store.name, view: await readMandate(tx) };
}

export default async function MandatePage() {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  const page = session && (await withTenant(session.tenantId, readPage));
  if (!page) return <NoStore />;
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-3">
      <header className="mb-2 flex flex-wrap items-center gap-x-4">
        <Logo />
        <p className="border-l border-garis-kuat pl-4 text-lg font-semibold">{page.storeName}</p>
      </header>
      <MandateForm initial={page.view} />
    </main>
  );
}
