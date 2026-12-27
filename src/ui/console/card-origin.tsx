import type { ConsoleCard } from "@/agent/console/decisions";
import { TextLink } from "./link";

// Jalan dari sebuah Kartu Restu ke tempat asalnya.
export function Origin({ conversationId, customerName, isProposal }: Pick<ConsoleCard, "conversationId" | "customerName" | "isProposal">) {
  if (isProposal) return <TextLink href="/batas-kuasa">Buka Batas Kuasa</TextLink>;
  return conversationId ? <TextLink href={`/percakapan/${conversationId}`}>{`Buka percakapan ${customerName}`}</TextLink> : <TextLink href="/misi">Buka misinya</TextLink>;
}
