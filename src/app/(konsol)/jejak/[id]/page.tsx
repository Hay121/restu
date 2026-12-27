import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { openTrace } from "@/agent/trace/runs";
import { ConsoleLink } from "@/ui/console/link";
import { Page } from "@/ui/console/page";
import { TraceView } from "@/ui/console/trace-view";
import { NoStore } from "@/ui/no-store";
import { titleOf } from "@/ui/trace/run";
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
    <Page
      title={titleOf(trace)}
      back={{ href: "/jejak", label: "Jejak" }}
      action={
        trace.status === "waiting_approval" && (
          <ConsoleLink href="/restu" className="tombol">
            Putuskan restunya
          </ConsoleLink>
        )
      }
    >
      <TraceView trace={trace} />
    </Page>
  );
}
