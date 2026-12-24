import type { Metadata } from "next";
import { listChats } from "@/agent/console/chats";
import { ChatList } from "@/ui/console/chat-list";
import { TextLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Percakapan" };

// Daftar percakapan (PRD §7.5 S4).
export default async function ChatsPage() {
  const now = new Date();
  const opened = await readPage((tx) => listChats(tx, now.getTime()));
  if (!opened) return <NoStore />;
  const { agent, content: chats } = opened;
  return (
    <Page title="Percakapan">
      {chats.length > 0 ? (
        <div className="max-w-3xl">
          <ChatList chats={chats} isPaused={agent.isPaused} now={now} />
        </div>
      ) : (
        <EmptyState text="Belum ada pelanggan yang menulis. Begitu ada, percakapannya muncul di sini, dan kamu bisa mengambil alih kapan saja.">
          <TextLink href="/demo">Kirim pesan sebagai pelanggan</TextLink>
        </EmptyState>
      )}
    </Page>
  );
}
