import type { Metadata } from "next";
import { readMandate } from "@/agent/mandate/view";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Batas Kuasa" };

export default async function MandatePage() {
  const opened = await readPage(readMandate);
  if (!opened) return <NoStore />;
  return (
    <main id="isi" tabIndex={-1} className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pt-3 outline-none lg:px-8">
      <MandateForm initial={opened.content} />
    </main>
  );
}
