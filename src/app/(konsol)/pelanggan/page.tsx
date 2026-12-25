import type { Metadata } from "next";
import { listCustomers } from "@/domain/customers/list";
import { CustomerList } from "@/ui/console/customer-list";
import { TextLink } from "@/ui/console/link";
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
      <Page title="Pelanggan">
        <EmptyState text="Belum ada pelanggan. Nama dan kontaknya tersimpan sendiri begitu ada yang menulis lewat chat.">
          <TextLink href="/demo">Coba menulis sebagai pelanggan</TextLink>
        </EmptyState>
      </Page>
    );
  }
  return (
    <Page title="Pelanggan" note={<p className="mt-1 text-tinta-2">{rows.length < total ? `${rows.length} dari ${total}` : total} pelanggan, yang belanjanya paling banyak di atas.</p>}>
      <CustomerList customers={rows} now={now} />
    </Page>
  );
}
