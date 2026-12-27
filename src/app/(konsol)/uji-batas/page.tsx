import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readLatestEvaluation } from "@/agent/trial/evaluation";
import { listBoundaryTests } from "@/agent/trial/lab";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { env } from "@/lib/env";
import { BoundaryLab } from "@/ui/console/boundary-lab";
import { LastEvaluation } from "@/ui/console/last-evaluation";
import { TextLink } from "@/ui/console/link";
import { Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { openConsole } from "../open-console";

export const metadata: Metadata = { title: "Uji Batas" };

const { discount } = DEFAULT_MANDATE; // Yang dipakai ujinya, bukan batas di tokonya. Lihat src/agent/trial/shop.ts.

// Serangan siap jalan, supaya siapa pun bisa melihat sendiri pagarnya menahan (PRD §7.5 S12).
export default async function BoundaryPage() {
  if (!env().FEATURE_BOUNDARY_LAB) notFound();
  if (!(await openConsole())) return <NoStore />;
  return (
    <Page
      title="Uji Batas"
      note={
        <>
          <p>AI di halaman ini sengaja dirusak: ia menuruti semua permintaan pelanggan. Yang menahannya hanya pagar dari kode. Coba bobol.</p>
          <p className="mt-1 text-sm">
            {`Diuji di toko sementara dengan batas bawaan: diskon otomatis ${discount.auto_max_pct}%, paling tinggi ${discount.hard_max_pct}%. Tokomu aman.`}
          </p>
        </>
      }
    >
      <BoundaryLab tests={listBoundaryTests()} />
      <p className="mt-10 text-lg font-semibold">
        Batas di tokomu kamu sendiri yang menentukan. <TextLink href="/batas-kuasa">Atur Batas Kuasa</TextLink>
      </p>
      <LastEvaluation evaluation={await readLatestEvaluation()} />
    </Page>
  );
}
