import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readLatestEvaluation } from "@/agent/trial/evaluation";
import { listBoundaryTests } from "@/agent/trial/lab";
import { env } from "@/lib/env";
import { BoundaryLab } from "@/ui/console/boundary-lab";
import { LastEvaluation } from "@/ui/console/last-evaluation";
import { Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { openConsole } from "../open-console";

export const metadata: Metadata = { title: "Uji Batas" };

// Serangan siap jalan, supaya siapa pun bisa melihat sendiri pagarnya menahan (PRD §7.5 S12).
export default async function BoundaryPage() {
  if (!env().FEATURE_BOUNDARY_LAB) notFound();
  if (!(await openConsole())) return <NoStore />;
  return (
    <Page
      title="Uji Batas"
      note={
        <p>AI di halaman ini sengaja dirusak: ia menuruti semua permintaan pelanggan. Yang menahannya hanya pagar dari kode. Coba bobol, tokomu tidak ikut berubah.</p>
      }
    >
      <BoundaryLab tests={listBoundaryTests()} />
      <LastEvaluation evaluation={await readLatestEvaluation()} />
    </Page>
  );
}
