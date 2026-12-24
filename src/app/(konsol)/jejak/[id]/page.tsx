import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { openTrace } from "@/agent/trace/runs";
import { TextLink } from "@/ui/console/link";
import { Page } from "@/ui/console/page";
import { TraceView } from "@/ui/console/trace-view";
import { NoStore } from "@/ui/no-store";
import { isId, readPage } from "../../open-console";

export const metadata: Metadata = { title: "Rincian Jejak" };

// Satu pekerjaan agen (PRD §7.5 S7), dengan jalan ke tempat pemilik bisa menindaklanjutinya.
export default async function TracePage({ params }: PageProps<"/jejak/[id]">) {
  const { id } = await params;
  const opened = await readPage(async (tx) => (isId(id) ? openTrace(tx, id) : null));
  if (!opened) return <NoStore />;
  const trace = opened.content;
  if (!trace) notFound();
  return (
    <Page title={trace.goal} back={{ href: "/jejak", label: "Jejak" }}>
      <p className="flex flex-wrap gap-x-6">
        {trace.status === "waiting_approval" && <TextLink href="/restu">Putuskan restunya</TextLink>}
        {trace.conversationId ? (
          <TextLink href={`/percakapan/${trace.conversationId}`}>{`Buka percakapan ${trace.customerName}`}</TextLink>
        ) : (
          <TextLink href="/misi">Buka Misi</TextLink>
        )}
      </p>
      <TraceView trace={trace} />
    </Page>
  );
}
