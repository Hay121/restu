import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readChat } from "@/agent/console/chats";
import { listCards } from "@/agent/console/decisions";
import type { Tx } from "@/db/tenant";
import { ChatFooter, ChatNews, HolderButton } from "@/ui/console/chat-actions";
import { ChatState } from "@/ui/console/chat-state";
import { ChatWindow } from "@/ui/console/chat-window";
import { CustomerOrders } from "@/ui/console/customer-orders";
import { DecisionStack } from "@/ui/console/decision-stack";
import { TextLink } from "@/ui/console/link";
import { Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { isId, readPage } from "../../open-console";

export const metadata: Metadata = { title: "Percakapan" };

// Satu percakapan (PRD §7.5 S4). Keputusannya di samping chat bila muat; di ponsel di atasnya, supaya terlihat lebih dulu.
export default async function ChatPage({ params }: PageProps<"/percakapan/[id]">) {
  const { id } = await params;
  const opened = await readPage((tx) => readOpenedChat(tx, id));
  if (!opened) return <NoStore />;
  if (!opened.content) notFound();

  const { store, agent } = opened;
  const { chat, cards } = opened.content;
  const { customerName, customerId, activity, newsRun, timeline, customer, orders } = chat;
  const isPressing = activity === "stuck" || activity === "working" || activity === "stopping";
  const hasNews = isPressing || (activity !== "waiting" && newsRun !== null);
  return (
    <Page
      title={customerName}
      back={{ href: "/percakapan", label: "Percakapan" }}
      action={<HolderButton chat={chat} />}
      note={<ChatState {...chat} isPaused={agent.isPaused} />}
    >
      <div className="grid grid-cols-1 gap-x-6 @2xl:grid-cols-[minmax(0,1fr)_21rem] @2xl:grid-rows-[auto_1fr]">
        <div className="min-w-0 @2xl:col-start-2">
          {(cards.length > 0 || hasNews) && <h2 className="sr-only">Kabar dari Restu</h2>}
          <DecisionStack key={id} cards={cards} ownerName={store.ownerName} customerId={customerId} isAtOrigin>
            {null}
          </DecisionStack>
          {isPressing && <ChatNews chat={chat} />}
        </div>
        <div className="min-w-0 @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1">
          <ChatWindow customerName={customerName} timeline={timeline}>
            <ChatFooter key={id} chat={chat} isPaused={agent.isPaused} />
          </ChatWindow>
        </div>
        <div className="min-w-0 @2xl:col-start-2">
          {hasNews && !isPressing && <ChatNews chat={chat} />}
          <CustomerOrders customer={customer} orders={orders} />
          <TextLink href={`/pelanggan/${customerId}`}>Lihat profilnya</TextLink>
        </div>
      </div>
    </Page>
  );
}

async function readOpenedChat(tx: Tx, id: string) {
  const chat = isId(id) ? await readChat(tx, id) : null;
  return chat && { chat, cards: (await listCards(tx)).filter(({ conversationId }) => conversationId === id) };
}
