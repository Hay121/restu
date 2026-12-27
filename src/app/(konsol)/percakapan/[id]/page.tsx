import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readChat } from "@/agent/console/chats";
import { listCards } from "@/agent/console/decisions";
import type { Tx } from "@/db/tenant";
import { listLatestMessages } from "@/domain/conversations/messages";
import { readCustomer } from "@/domain/customers/list";
import { ChatFooter, ChatNews } from "@/ui/console/chat-actions";
import { ChatHead } from "@/ui/console/chat-head";
import { ChatState } from "@/ui/console/chat-state";
import { daysOf } from "@/ui/console/chat-turns";
import { ChatWindow } from "@/ui/console/chat-window";
import { CustomerContact } from "@/ui/console/customer-note";
import { CustomerOrders } from "@/ui/console/customer-orders";
import { DecisionStack } from "@/ui/console/decision-stack";
import { TextLink } from "@/ui/console/link";
import { Note } from "@/ui/console/note";
import { Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { isId, readPage } from "../../open-console";

const ORDERS_SHOWN = 3; // Selebihnya ada di profilnya.

export const metadata: Metadata = { title: "Percakapan" };

// Satu percakapan (PRD §7.5 S4). Keputusannya di samping chat bila muat; di ponsel di atasnya, supaya terlihat lebih dulu.
export default async function ChatPage({ params }: PageProps<"/percakapan/[id]">) {
  const { id } = await params;
  const now = new Date();
  const opened = await readPage((tx) => readOpenedChat(tx, id, now));
  if (!opened) return <NoStore />;
  if (!opened.content) notFound();

  const { store, agent } = opened;
  const { chat, cards, messages, profile } = opened.content;
  const { customerName, customerId, activity, newsRun, timeline, customer } = chat;
  const isPressing = activity === "stuck" || activity === "working" || activity === "stopping";
  const hasNews = isPressing || (activity !== "waiting" && newsRun !== null);
  return (
    <Page
      title={customerName}
      lead={<ChatHead customerId={customerId} customerName={customerName} />}
      action={<ChatState {...chat} isPaused={agent.isPaused} isQuestion={cards.some(({ status, isQuestion }) => status === "pending" && isQuestion)} isOnDesk />}
    >
      <div className="mt-3 grid grid-cols-1 gap-x-8 @2xl:grid-cols-[minmax(0,1fr)_21rem] @2xl:grid-rows-[auto_1fr]">
        <div className="grid min-w-0 content-start gap-5 has-[>div:not(:empty)]:mb-6 *:mt-0! @2xl:col-start-2">
          {(cards.length > 0 || hasNews) && <h2 className="sr-only">Kabar dari Restu</h2>}
          <DecisionStack key={id} cards={cards} ownerName={store.ownerName} customerId={customerId} isAtOrigin>
            {null}
          </DecisionStack>
          {isPressing && <ChatNews chat={chat} />}
        </div>
        <div className="min-w-0 @2xl:sticky @2xl:top-20 @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1 @2xl:self-start">
          <ChatWindow customerName={customerName} timeline={timeline} days={daysOf(messages, now)} isWorking={activity === "working"}>
            <ChatFooter key={id} chat={chat} isPaused={agent.isPaused} />
          </ChatWindow>
        </div>
        <div className="grid min-w-0 content-start gap-6 @max-2xl:mt-6 @2xl:col-start-2">
          {hasNews && !isPressing && <ChatNews chat={chat} />}
          {profile && (
            <>
              <CustomerOrders customer={customer} orders={profile.orders.slice(0, ORDERS_SHOWN)} now={now} />
              <Note>
                <CustomerContact {...profile} />
                <div className="mt-3 border-t-2 border-dashed border-garis pt-1">
                  <TextLink href={`/pelanggan/${customerId}`}>Lihat profilnya</TextLink>
                </div>
              </Note>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}

async function readOpenedChat(tx: Tx, id: string, now: Date) {
  const chat = isId(id) ? await readChat(tx, id) : null;
  if (!chat) return null;
  const cards = (await listCards(tx, now)).filter(({ conversationId }) => conversationId === id);
  return { chat, cards, messages: await listLatestMessages(tx, id, chat.timeline.length), profile: await readCustomer(tx, chat.customerId) };
}
