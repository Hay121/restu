import type { Metadata } from "next";
import { listChats } from "@/agent/console/chats";
import { listCards } from "@/agent/console/decisions";
import { QuietChat } from "@/ui/art/scenes";
import { BranchLink } from "@/ui/console/branches";
import { ChatList } from "@/ui/console/chat-list";
import { ConsoleLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Percakapan" };

// Daftar percakapan (PRD §7.5 S4).
export default async function ChatsPage() {
  const now = new Date();
  const opened = await readPage(async (tx) => ({ chats: await listChats(tx, now.getTime()), cards: await listCards(tx, now) }));
  if (!opened) return <NoStore />;
  const { agent, content } = opened;
  return (
    <Page title="Percakapan" action={<BranchLink from="/percakapan" />}>
      {content.chats.length > 0 ? (
        <ChatList {...content} isPaused={agent.isPaused} now={now} />
      ) : (
        <EmptyState scene={QuietChat} text="Belum ada pelanggan yang menulis. Begitu ada, percakapannya muncul di sini, dan kamu bisa mengambil alih kapan saja.">
          <ConsoleLink href="/demo" className="tombol">
            Kirim pesan sebagai pelanggan
          </ConsoleLink>
        </EmptyState>
      )}
    </Page>
  );
}
