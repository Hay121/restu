import type { ChatView } from "@/agent/console/chats";
import { addHours, formatDate } from "@/lib/time";

type Entry = ChatView["timeline"][number];
export type Message = Extract<Entry, { kind: "message" }>;
export type Steps = Extract<Entry, { kind: "steps" }>;

// Satu bagian obrolan: pesannya, dan langkah Restu yang menghasilkannya. isFirst: awal dari pesan berurutan orang yang sama,
// jadi wajah dan namanya cukup sekali. day: hanya di pesan pertama hari itu.
export type Turn = { key: string; message?: Message; isFirst: boolean; steps?: Steps; day?: string };

// Langkah selalu tercatat sebelum balasannya. Di layar balasannya yang dibaca dulu, lalu cara Restu sampai ke sana. Langkah
// yang belum menghasilkan balasan berdiri sendiri. days: hari tiap pesan menurut id-nya.
export function turnsOf(timeline: Entry[], days: Record<string, string> = {}): Turn[] {
  const turns: Turn[] = [];
  let today: string | undefined;
  let steps: Steps | undefined;
  const closeSteps = () => {
    if (steps) turns.push({ key: keyOf(steps), isFirst: true, steps });
    steps = undefined;
  };
  for (const entry of timeline) {
    if (entry.kind === "steps") {
      closeSteps();
      steps = entry;
      continue;
    }
    const isReply = entry.sender === "agent" || entry.sender === "system";
    if (!isReply) closeSteps();
    const day = days[entry.id] === today ? undefined : days[entry.id];
    today = day ?? today;
    const before = turns.at(-1);
    const isFirst = day !== undefined || before?.steps !== undefined || before?.message?.sender !== entry.sender;
    turns.push({ key: entry.id, message: entry, isFirst, steps, day });
    steps = undefined;
  }
  closeSteps();
  return turns;
}

// Id langkah hanya unik di dalam satu run.
const keyOf = ({ runId, steps: [first] }: Steps) => `${runId}-${first?.id}`;

// Hari tiap pesan: "Hari ini", "Kemarin", atau tanggalnya.
export function daysOf(messages: { id: string; createdAt: Date }[], now: Date): Record<string, string> {
  const today = formatDate(now), yesterday = formatDate(addHours(now, -24));
  const nameOf = (day: string) => (day === today ? "Hari ini" : day === yesterday ? "Kemarin" : day);
  return Object.fromEntries(messages.map(({ id, createdAt }) => [id, nameOf(formatDate(createdAt))]));
}
