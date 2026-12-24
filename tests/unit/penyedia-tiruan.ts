import { vi } from "vitest";

// Jawaban tiruan: status dan isinya, atau galat jaringan.
export type Reply = [status: number, body: unknown] | Error;
export type Sent = { method: string | undefined; url: string; headers: Record<string, string>; body: unknown };

// Menggantikan fetch, jadi tidak ada permintaan yang keluar dari komputer ini. Jawabannya dipakai menurut urutan, dan
// setiap permintaan dicatat supaya bentuknya bisa diperiksa.
export function answerWith(...replies: Reply[]): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const reply = replies[sent.length] ?? new Error(`Permintaan ke-${sent.length + 1} tidak diduga`);
    const headers = Object.fromEntries(new Headers(init.headers));
    sent.push({ method: init.method, url, headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (reply instanceof Error) throw reply;
    const [status, body] = reply;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  });
  return sent;
}

// Bentuk galat fetch di Node: sebabnya ada di cause.code.
export const networkError = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });
export const timeout = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");
