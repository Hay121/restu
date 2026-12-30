import type { Metadata } from "next";
import { listCustomers } from "@/domain/customers/list";
import { QuietChat } from "@/ui/art/scenes";
import { CustomerList } from "@/ui/console/customer-list";
import { ConsoleLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Pelanggan" };

// Daftar pelanggan (PRD §7.5 S10).
export default async function CustomersPage() {
  const now = new Date();
  const opened = await readPage(listCustomers);
  if (!opened) return <NoStore />;
  const { total, rows } = opened.content;
  if (rows.length === 0) {
    return (
      <Page title="Pelanggan" back={{ href: "/percakapan", label: "Percakapan" }}>
        <EmptyState scene={QuietChat} text="Belum ada pelanggan. Nama dan kontaknya tersimpan sendiri begitu ada yang menulis lewat chat.">
          <ConsoleLink href="/demo" className="tombol">
            Coba menulis sebagai pelanggan
          </ConsoleLink>
        </EmptyState>
      </Page>
    );
  }
  return (
    <Page title="Pelanggan" back={{ href: "/percakapan", label: "Percakapan" }} note={`${rows.length < total ? `${rows.length} dari ${total}` : total} orang, belanja terbanyak di atas.`}>
      <CustomerList customers={rows} now={now} />
    </Page>
  );
}
