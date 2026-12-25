import { expect, it, vi } from "vitest";
import { useRefresh } from "@/ui/console/use-refresh";

// Yang dipakai useRefresh dari React, dibuat sesederhana mungkin: tiap kali digambar, efeknya langsung dijalankan.
const screen = vi.hoisted(() => ({ isRefreshing: false, waiting: { current: [] }, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => screen }));
vi.mock("react", () => ({
  useRef: () => screen.waiting,
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => effect(),
  useTransition: () => [screen.isRefreshing, (start: () => void) => ((screen.isRefreshing = true), start())],
}));

// Tombol pemilik menunggu janji ini, supaya tidak sempat ditekan dua kali selama layarnya masih yang lama.
it("janjinya baru ditepati sesudah isi layarnya berganti", async () => {
  const done = vi.fn();
  const refreshed = useRefresh()().then(done);
  expect(screen.refresh).toHaveBeenCalledTimes(1);
  useRefresh(); // Digambar lagi selama masih dimuat.
  await new Promise(setImmediate);
  expect(done).not.toHaveBeenCalled();

  screen.isRefreshing = false;
  useRefresh();
  await refreshed;
  expect(done).toHaveBeenCalledTimes(1);
});
