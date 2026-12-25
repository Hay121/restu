import type { Metadata } from "next";
import { connection } from "next/server";
import { checkHealth } from "@/agent/health";
import { Logo } from "@/ui/logo";
import { ServiceStatus } from "@/ui/service-status";

export const metadata: Metadata = { title: "Status layanan" };

export default async function StatusPage() {
  await connection(); // Tanpa ini halamannya dirakit sekali saat build, lalu keadaannya tidak pernah berubah.
  const health = await checkHealth();
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-4 pb-16">
      <Logo />
      <div className="mt-8 max-w-3xl md:mt-16">
        <h1 className="text-2xl font-bold">Status layanan</h1>
        <ServiceStatus health={health} checkedAt={new Date()} />
      </div>
    </main>
  );
}
