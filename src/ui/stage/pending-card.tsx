import { ApprovalCard } from "./approval-card";
import { BulkCard } from "./bulk-card";
import type { CardProps } from "./card-frame";
import { QuestionCard } from "./question-card";

// Kartu yang sesuai dengan yang ditunggu dari pemilik: jawaban, izin untuk banyak pesan, atau izin untuk satu aksi.
export function PendingCard(props: CardProps) {
  const { form } = props.approval.card;
  if (form?.field === "answer") return <QuestionCard {...props} />;
  if (form?.field === "messages") return <BulkCard {...props} form={form} />;
  return <ApprovalCard {...props} form={form} />;
}
