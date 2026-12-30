import { setTimeout as sleep } from "node:timers/promises";
import type { StageView } from "../src/agent/trace/stage.ts";
import { STORE } from "../src/db/seed/data.ts";

export type Visit = { cookie: string; location: string | null; page: string; slug: string | undefined; ms: number };

const FOLLOW_MS = 90_000;
const IDLE_MS = 500;

// Mengunjungi aplikasi yang sedang berjalan seperti peramban, lewat rute yang sama dengan yang dipakai layarnya. Dipakai uji
// asap, uji beban, dan perekam Mode Tur.
export function visitorOf(site: string) {
  const get = (path: string, cookie = "") => fetch(site + path, { headers: { cookie }, redirect: "manual" });
  const post = (path: string, cookie: string, body: BodyInit, { type = "application/json", method = "POST" } = {}) =>
    fetch(site + path, { method, headers: { origin: site, cookie, "content-type": type }, body, redirect: "manual" });

  // Menekan "Coba demo" sebagai pengunjung baru, lalu membuka tokonya.
  async function visit(): Promise<Visit> {
    const startedAt = Date.now();
    const response = await fetch(`${site}/api/demo/start`, { method: "POST", headers: { origin: site }, redirect: "manual" });
    const [cookie = ""] = (response.headers.getSetCookie()[0] ?? "").split(";");
    const page = await (await get("/demo", cookie)).text();
    const slug = page.match(new RegExp(`${STORE.slugPrefix}-[0-9a-f]{8}`))?.[0];
    return { cookie, location: response.headers.get("location"), page, slug, ms: Date.now() - startedAt };
  }

  // Panggung toko itu, dibuka sebagai satu pelanggan.
  function stageOf({ cookie, page }: Visit, customer: string) {
    const customerId = page.match(new RegExp(`<button[^>]* value="([^"]+)"[^>]* aria-label="${customer}"`))?.[1];
    const press = (path: string, body: object = {}) => post(`/api/${path}`, cookie, JSON.stringify({ customerId, ...body }));
    const sync = async (after: number): Promise<StageView> => (await get(`/api/sync?customer=${customerId}&after=${after}`, cookie)).json();
    // Terus bertanya seperti layarnya sampai keadaannya tercapai. Kalau waktunya habis, hasilnya keadaan yang terakhir.
    async function follow(view: StageView, isReached: (view: StageView) => boolean): Promise<StageView> {
      const deadline = Date.now() + FOLLOW_MS;
      while (!isReached(view) && Date.now() < deadline) {
        if (view.askAgainMs !== 0) await sleep(IDLE_MS);
        view = await sync(view.cursor);
      }
      return view;
    }
    return { customerId, press, sync, follow };
  }

  return { get, post, visit, stageOf };
}

// Agennya selesai, atau sedang menunggu pemilik.
export const isAtRest = ({ activity }: StageView) => activity !== "working" && activity !== "stopping";
