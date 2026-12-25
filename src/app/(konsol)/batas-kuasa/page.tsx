import type { Metadata } from "next";
import { readMandate } from "@/agent/mandate/view";
import { readTrust } from "@/agent/trust/view";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { Trust } from "@/ui/mandate/trust";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Batas Kuasa" };

export default async function MandatePage() {
  const opened = await readPage(async (tx) => ({ mandate: await readMandate(tx), trust: await readTrust(tx) }));
  if (!opened) return <NoStore />;
  const { mandate, trust } = opened.content;
  return (
    <main id="isi" tabIndex={-1} className="@container mx-auto w-full max-w-6xl px-5 pt-3 outline-none lg:px-8">
      <MandateForm initial={mandate}>{trust && <Trust {...trust} />}</MandateForm>
    </main>
  );
}
